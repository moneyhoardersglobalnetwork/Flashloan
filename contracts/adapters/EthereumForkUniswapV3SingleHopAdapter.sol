// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IUniswapV3FactoryLike {
    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address pool);
}

interface IUniswapV3SwapRouter02Like {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }
    function exactInputSingle(ExactInputSingleParams calldata params) external returns (uint256 amountOut);
}

interface IDexExecutionPolicyLike {
    function validateSwap(
        address router,
        address pool,
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        bytes calldata data
    ) external view returns (bool);
}

/// @title UniswapV3SingleHopAdapter
/// @notice Narrow, typed Ethereum fork-only adapter for Uniswap V3 SwapRouter02 exact-input single-hop swaps.
/// @dev The trusted executor is the only caller. The adapter never accepts arbitrary calldata,
///      recipient addresses, router addresses, or pool addresses from the caller.
contract EthereumForkUniswapV3SingleHopAdapter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant FORK_CHAIN_ID = 31337;
    address public immutable EXECUTOR;
    IUniswapV3FactoryLike public immutable FACTORY;
    IUniswapV3SwapRouter02Like public immutable ROUTER;
    IDexExecutionPolicyLike public immutable POLICY;

    error WrongChain();
    error InvalidConfiguration();
    error UnauthorizedExecutor();
    error InvalidSwap();
    error Expired();
    error PoolNotFound();
    error PolicyRejected();
    error InputTransferMismatch();
    error InputNotFullySpent();
    error OutputMismatch();
    error ExecutorOutputMismatch();

    event SwapExecuted(
        address indexed tokenIn,
        address indexed tokenOut,
        address indexed pool,
        uint24 fee,
        uint256 amountIn,
        uint256 amountOut
    );

    constructor(address executor, address factory, address router, address policy) {
        if (block.chainid != FORK_CHAIN_ID) revert WrongChain();
        if (
            executor == address(0) || factory == address(0) || router == address(0) || policy == address(0)
                || executor.code.length == 0 || factory.code.length == 0 || router.code.length == 0
                || policy.code.length == 0
        ) revert InvalidConfiguration();
        EXECUTOR = executor;
        FACTORY = IUniswapV3FactoryLike(factory);
        ROUTER = IUniswapV3SwapRouter02Like(router);
        POLICY = IDexExecutionPolicyLike(policy);
    }

    /// @notice Swaps an exact input amount and sends all output directly to the trusted executor.
    /// @param fee Uniswap V3 pool fee in hundredths of a basis point (e.g. 500 = 0.05%).
    /// @param amountOutMinimum Caller-provided hard minimum; the flash-loan engine separately
    ///        enforces the final net-profit floor after lender repayment.
    /// @param deadline Unix timestamp after which this swap must not execute.
    function swapExactInputSingle(
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        uint256 amountOutMinimum,
        uint256 deadline
    ) external nonReentrant returns (uint256 amountOut) {
        if (msg.sender != EXECUTOR) revert UnauthorizedExecutor();
        if (
            tokenIn == address(0) || tokenOut == address(0) || tokenIn == tokenOut
                || fee == 0 || amountIn == 0 || amountOutMinimum == 0
        ) revert InvalidSwap();
        if (block.timestamp > deadline) revert Expired();

        address pool = FACTORY.getPool(tokenIn, tokenOut, fee);
        if (pool == address(0) || pool.code.length == 0) revert PoolNotFound();

        IUniswapV3SwapRouter02Like.ExactInputSingleParams memory params =
            IUniswapV3SwapRouter02Like.ExactInputSingleParams({
                tokenIn: tokenIn,
                tokenOut: tokenOut,
                fee: fee,
                recipient: address(this),
                amountIn: amountIn,
                amountOutMinimum: amountOutMinimum,
                sqrtPriceLimitX96: 0
            });
        bytes memory routerCall = abi.encodeWithSelector(
            IUniswapV3SwapRouter02Like.exactInputSingle.selector, params
        );
        if (
            !POLICY.validateSwap(
                address(ROUTER), pool, tokenIn, tokenOut, amountIn, amountOutMinimum, routerCall
            )
        ) revert PolicyRejected();

        IERC20 input = IERC20(tokenIn);
        IERC20 output = IERC20(tokenOut);
        uint256 inputBalanceBefore = input.balanceOf(address(this));
        uint256 outputBalanceBefore = output.balanceOf(address(this));
        uint256 executorOutputBefore = output.balanceOf(EXECUTOR);

        input.safeTransferFrom(EXECUTOR, address(this), amountIn);
        if (input.balanceOf(address(this)) != inputBalanceBefore + amountIn) {
            revert InputTransferMismatch();
        }

        input.forceApprove(address(ROUTER), amountIn);
        amountOut = ROUTER.exactInputSingle(params);
        input.forceApprove(address(ROUTER), 0);

        if (input.balanceOf(address(this)) != inputBalanceBefore) revert InputNotFullySpent();
        uint256 measuredOutput = output.balanceOf(address(this)) - outputBalanceBefore;
        if (measuredOutput == 0 || measuredOutput != amountOut || measuredOutput < amountOutMinimum) {
            revert OutputMismatch();
        }

        output.safeTransfer(EXECUTOR, measuredOutput);
        if (output.balanceOf(address(this)) != outputBalanceBefore) revert OutputMismatch();
        if (output.balanceOf(EXECUTOR) != executorOutputBefore + measuredOutput) {
            revert ExecutorOutputMismatch();
        }

        emit SwapExecuted(tokenIn, tokenOut, pool, fee, amountIn, measuredOutput);
    }
}
