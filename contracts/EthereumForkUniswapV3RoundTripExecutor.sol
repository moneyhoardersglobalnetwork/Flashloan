// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IAaveEngineStrategyBinding {
    function STRATEGY_EXECUTOR() external view returns (address);
}

interface IBoundUniswapV3Adapter {
    function EXECUTOR() external view returns (address);
    function swapExactInputSingle(
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        uint256 amountOutMinimum,
        uint256 deadline
    ) external returns (uint256 amountOut);
}

/// @title Ethereum forkUniswapV3RoundTripExecutor
/// @notice Narrow two-leg, same-venue executor for atomic Aave callback/fork validation.
/// @dev This is an execution primitive, not an arbitrage strategy. It deliberately
///      supports only standard exact-balance ERC-20s and one Uniswap V3 fee tier per leg.
contract EthereumForkUniswapV3RoundTripExecutor {
    using SafeERC20 for IERC20;

    uint256 public constant FORK_CHAIN_ID = 31337;
    uint256 public constant MAX_DEADLINE_WINDOW = 300;

    struct RouteParams {
        address intermediateToken;
        uint24 firstFee;
        uint24 secondFee;
        uint256 minIntermediateOut;
        uint256 minFinalOut;
        uint256 deadline;
    }

    address public immutable DEPLOYER;
    address public adapter;
    address public engine;

    error WrongChain();
    error InvalidConfiguration();
    error Unauthorized();
    error AdapterAlreadySet();
    error EngineAlreadySet();
    error EngineNotSet();
    error InvalidRoute();
    error IntermediateBalanceMismatch();
    error FinalBalanceMismatch();

    event AdapterConfigured(address indexed adapter);
    event EngineConfigured(address indexed engine);
    event RoundTripExecuted(
        address indexed borrowedAsset,
        address indexed intermediateToken,
        uint256 amountIn,
        uint256 intermediateOut,
        uint256 finalOut
    );

    constructor() {
        if (block.chainid != FORK_CHAIN_ID) revert WrongChain();
        DEPLOYER = msg.sender;
    }

    /// @notice One-time binding to an adapter deployed against this executor's address.
    /// @dev Deploy this executor first, then the adapter with executor=address(this).
    function setAdapter(address adapter_) external {
        if (msg.sender != DEPLOYER) revert Unauthorized();
        if (adapter != address(0)) revert AdapterAlreadySet();
        if (engine != address(0) || adapter_ == address(0) || adapter_.code.length == 0) {
            revert InvalidConfiguration();
        }
        if (IBoundUniswapV3Adapter(adapter_).EXECUTOR() != address(this)) {
            revert InvalidConfiguration();
        }
        adapter = adapter_;
        emit AdapterConfigured(adapter_);
    }

    /// @notice One-time binding to the Aave engine that owns this executor.
    /// @dev Configure the adapter before deploying/binding the engine.
    function setEngine(address engine_) external {
        if (msg.sender != DEPLOYER) revert Unauthorized();
        if (engine != address(0)) revert EngineAlreadySet();
        if (
            adapter == address(0) || engine_ == address(0) || engine_.code.length == 0
        ) revert InvalidConfiguration();
        if (IAaveEngineStrategyBinding(engine_).STRATEGY_EXECUTOR() != address(this)) {
            revert InvalidConfiguration();
        }
        engine = engine_;
        emit EngineConfigured(engine_);
    }

    /// @notice Executes asset -> intermediate -> asset in one Aave callback.
    /// @dev The Aave engine independently enforces principal + premium + minProfit.
    function execute(address asset, uint256 amount, bytes calldata params) external {
        if (engine == address(0) || adapter == address(0)) revert EngineNotSet();
        if (msg.sender != engine) revert Unauthorized();
        if (asset == address(0) || amount == 0) revert InvalidRoute();

        RouteParams memory route = abi.decode(params, (RouteParams));
        if (
            route.intermediateToken == address(0) || route.intermediateToken == asset
                || route.firstFee == 0 || route.secondFee == 0
                || route.minIntermediateOut == 0 || route.minFinalOut == 0
                || route.deadline < block.timestamp
                || route.deadline > block.timestamp + MAX_DEADLINE_WINDOW
        ) revert InvalidRoute();

        IERC20 borrowed = IERC20(asset);
        IERC20 intermediate = IERC20(route.intermediateToken);
        uint256 borrowedBefore = borrowed.balanceOf(address(this));
        uint256 intermediateBefore = intermediate.balanceOf(address(this));

        borrowed.safeTransferFrom(msg.sender, address(this), amount);
        borrowed.forceApprove(adapter, amount);
        uint256 intermediateOut = IBoundUniswapV3Adapter(adapter).swapExactInputSingle(
            asset,
            route.intermediateToken,
            route.firstFee,
            amount,
            route.minIntermediateOut,
            route.deadline
        );
        if (intermediate.balanceOf(address(this)) != intermediateBefore + intermediateOut) {
            revert IntermediateBalanceMismatch();
        }

        intermediate.forceApprove(adapter, intermediateOut);
        uint256 finalOut = IBoundUniswapV3Adapter(adapter).swapExactInputSingle(
            route.intermediateToken,
            asset,
            route.secondFee,
            intermediateOut,
            route.minFinalOut,
            route.deadline
        );
        if (intermediate.balanceOf(address(this)) != intermediateBefore) {
            revert IntermediateBalanceMismatch();
        }
        if (borrowed.balanceOf(address(this)) != borrowedBefore + finalOut) {
            revert FinalBalanceMismatch();
        }

        borrowed.safeTransfer(msg.sender, finalOut);
        if (
            borrowed.balanceOf(address(this)) != borrowedBefore
                || intermediate.balanceOf(address(this)) != intermediateBefore
        ) revert FinalBalanceMismatch();

        emit RoundTripExecuted(asset, route.intermediateToken, amount, intermediateOut, finalOut);
    }
}
