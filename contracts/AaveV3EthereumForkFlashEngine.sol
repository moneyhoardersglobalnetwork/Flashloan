// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

interface IAaveV3PoolAddressesProvider {
    function getPool() external view returns (address);
}

interface IAaveV3Pool {
    function flashLoanSimple(
        address receiverAddress,
        address asset,
        uint256 amount,
        bytes calldata params,
        uint16 referralCode
    ) external;
}

interface IFlashLoanPolicyRegistry {
    function validateOperation(address operator, address lender, address token, bytes32 strategyId)
        external
        view
        returns (bool);
}

/// @notice Strategy modules must return the borrowed asset to this engine.
/// @dev The engine grants an exact, temporary allowance for the borrowed amount only.
interface IFlashLoanStrategyExecutor {
    function execute(address asset, uint256 amount, bytes calldata params) external;
}

/// @title AaveV3Ethereum forkFlashEngine
/// @notice Single-asset Aave V3 flash-loan receiver for Ethereum fork (chain ID 31337).
/// @dev This is an execution kernel, not a ready-made arbitrage strategy. Only a
///      separately reviewed immutable strategy executor can perform the trade.
contract AaveV3EthereumForkFlashEngine is Ownable, Pausable {
    using SafeERC20 for IERC20;

    uint256 public constant FORK_CHAIN_ID = 31337;
    uint16 public constant REFERRAL_CODE = 0;

    IAaveV3PoolAddressesProvider public immutable ADDRESSES_PROVIDER;
    IFlashLoanPolicyRegistry public immutable POLICY_REGISTRY;
    IFlashLoanStrategyExecutor public immutable STRATEGY_EXECUTOR;

    struct ActiveOperation {
        bool active;
        address operator;
        address pool;
        address asset;
        uint256 amount;
        uint256 minProfit;
        uint256 maxPremium;
        uint256 deadline;
        uint256 startingBalance;
        uint256 expectedPostRepaymentBalance;
        bytes32 strategyId;
        bytes32 paramsHash;
    }

    ActiveOperation private _operation;
    // Remains true until the Pool has pulled repayment and post-repayment checks finish.
    // The callback clears _operation.active before returning to Aave, so that flag alone
    // cannot prevent token-hook reentry during the lender's repayment transfer.
    bool private _flashLoanInProgress;

    error WrongChain();
    error ZeroAddress();
    error InvalidConfiguration();
    error InvalidAmount();
    error InvalidDeadline();
    error OperationAlreadyActive();
    error NoActiveOperation();
    error UnauthorizedPool();
    error InvalidInitiator();
    error CallbackMismatch();
    error PremiumTooHigh();
    error Expired();
    error InsufficientProfit();
    error OperationNotCompleted();
    error RepaymentMismatch();

    event FlashLoanStarted(
        address indexed operator,
        address indexed asset,
        uint256 amount,
        bytes32 indexed strategyId,
        uint256 deadline
    );
    event FlashLoanSettled(
        address indexed asset,
        uint256 amount,
        uint256 premium,
        uint256 profit,
        bytes32 indexed strategyId
    );

    constructor(
        address initialOwner,
        address addressesProvider,
        address policyRegistry,
        address strategyExecutor
    ) Ownable(initialOwner) {
        if (block.chainid != FORK_CHAIN_ID) revert WrongChain();
        if (
            initialOwner == address(0) || addressesProvider == address(0)
                || policyRegistry == address(0) || strategyExecutor == address(0)
        ) revert ZeroAddress();
        if (
            addressesProvider.code.length == 0 || policyRegistry.code.length == 0
                || strategyExecutor.code.length == 0
        ) revert InvalidConfiguration();

        ADDRESSES_PROVIDER = IAaveV3PoolAddressesProvider(addressesProvider);
        POLICY_REGISTRY = IFlashLoanPolicyRegistry(policyRegistry);
        STRATEGY_EXECUTOR = IFlashLoanStrategyExecutor(strategyExecutor);
    }

    /// @notice Starts one policy-approved, single-asset Aave V3 flash loan.
    /// @param maxPremium Upper bound for the lender premium, denominated in asset units.
    /// @param minProfit Minimum net profit that must remain after principal and premium repayment.
    function startFlashLoan(
        address asset,
        uint256 amount,
        bytes32 strategyId,
        bytes calldata params,
        uint256 minProfit,
        uint256 maxPremium,
        uint256 deadline
    ) external whenNotPaused {
        if (_flashLoanInProgress || _operation.active) revert OperationAlreadyActive();
        if (asset == address(0) || strategyId == bytes32(0)) revert ZeroAddress();
        if (asset.code.length == 0) revert InvalidConfiguration();
        if (amount == 0 || minProfit == 0) revert InvalidAmount();
        if (deadline < block.timestamp) revert InvalidDeadline();

        address pool = ADDRESSES_PROVIDER.getPool();
        if (pool == address(0) || pool.code.length == 0) revert InvalidConfiguration();
        if (!POLICY_REGISTRY.validateOperation(msg.sender, pool, asset, strategyId)) {
            revert InvalidConfiguration();
        }

        uint256 startingBalance = IERC20(asset).balanceOf(address(this));
        _operation = ActiveOperation({
            active: true,
            operator: msg.sender,
            pool: pool,
            asset: asset,
            amount: amount,
            minProfit: minProfit,
            maxPremium: maxPremium,
            deadline: deadline,
            startingBalance: startingBalance,
            expectedPostRepaymentBalance: 0,
            strategyId: strategyId,
            paramsHash: keccak256(params)
        });

        emit FlashLoanStarted(msg.sender, asset, amount, strategyId, deadline);
        _flashLoanInProgress = true;
        IAaveV3Pool(pool).flashLoanSimple(address(this), asset, amount, params, REFERRAL_CODE);

        if (_operation.active) revert OperationNotCompleted();

        // The callback records the exact balance expected after principal and premium
        // have been pulled. Exact-balance assets are required by this initial engine.
        uint256 expectedBalance = _operation.expectedPostRepaymentBalance;
        IERC20 token = IERC20(asset);
        token.forceApprove(pool, 0);
        if (token.balanceOf(address(this)) != expectedBalance) revert RepaymentMismatch();
        _flashLoanInProgress = false;
    }

    /// @notice Aave V3 callback. Only the currently resolved Pool can invoke it.
    function executeOperation(
        address asset,
        uint256 amount,
        uint256 premium,
        address initiator,
        bytes calldata params
    ) external returns (bool) {
        ActiveOperation memory op = _operation;
        if (!op.active) revert NoActiveOperation();
        if (msg.sender != op.pool) revert UnauthorizedPool();
        if (initiator != address(this)) revert InvalidInitiator();
        if (
            asset != op.asset || amount != op.amount || keccak256(params) != op.paramsHash
        ) revert CallbackMismatch();
        if (block.timestamp > op.deadline) revert Expired();
        if (premium > op.maxPremium) revert PremiumTooHigh();

        IERC20 token = IERC20(asset);
        token.forceApprove(address(STRATEGY_EXECUTOR), amount);
        STRATEGY_EXECUTOR.execute(asset, amount, params);
        token.forceApprove(address(STRATEGY_EXECUTOR), 0);

        uint256 amountOwed = amount + premium;
        uint256 requiredBalance = op.startingBalance + amountOwed + op.minProfit;
        uint256 finalBalance = token.balanceOf(address(this));
        if (finalBalance < requiredBalance) revert InsufficientProfit();

        token.forceApprove(op.pool, amountOwed);
        _operation.expectedPostRepaymentBalance = finalBalance - amountOwed;
        _operation.active = false;

        emit FlashLoanSettled(
            asset,
            amount,
            premium,
            finalBalance - op.startingBalance - amountOwed,
            op.strategyId
        );
        return true;
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    function operationActive() external view returns (bool) {
        return _operation.active;
    }
}
