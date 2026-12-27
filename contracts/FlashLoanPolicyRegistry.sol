// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// @notice Initial security foundation. This registry validates policy only;
/// it deliberately does not initiate flash loans or call external protocols.
contract FlashLoanPolicyRegistry is Ownable, Pausable {
    mapping(address => bool) public operators;
    mapping(address => bool) public approvedLenders;
    mapping(address => bool) public approvedTokens;
    mapping(bytes32 => bool) public approvedStrategies;

    error ZeroAddress();
    error ZeroStrategyId();
    error OperatorNotApproved();
    error LenderNotApproved();
    error TokenNotApproved();
    error StrategyNotApproved();

    event OperatorUpdated(address indexed account, bool allowed);
    event LenderUpdated(address indexed lender, bool allowed);
    event TokenUpdated(address indexed token, bool allowed);
    event StrategyUpdated(bytes32 indexed strategyId, bool allowed);

    constructor(address initialOwner) Ownable(initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
    }

    function setOperator(address account, bool allowed) external onlyOwner {
        if (account == address(0)) revert ZeroAddress();
        operators[account] = allowed;
        emit OperatorUpdated(account, allowed);
    }

    function setLender(address lender, bool allowed) external onlyOwner {
        if (lender == address(0)) revert ZeroAddress();
        approvedLenders[lender] = allowed;
        emit LenderUpdated(lender, allowed);
    }

    function setToken(address token, bool allowed) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        approvedTokens[token] = allowed;
        emit TokenUpdated(token, allowed);
    }

    function setStrategy(bytes32 strategyId, bool allowed) external onlyOwner {
        if (strategyId == bytes32(0)) revert ZeroStrategyId();
        approvedStrategies[strategyId] = allowed;
        emit StrategyUpdated(strategyId, allowed);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Checks all policy dimensions. A future executor must call this
    /// immediately before initiating a loan and must still enforce repayment,
    /// callback authentication, deadlines, slippage, and minimum profit itself.
    function validateOperation(
        address operator,
        address lender,
        address token,
        bytes32 strategyId
    ) external view whenNotPaused returns (bool) {
        if (!operators[operator]) revert OperatorNotApproved();
        if (!approvedLenders[lender]) revert LenderNotApproved();
        if (!approvedTokens[token]) revert TokenNotApproved();
        if (!approvedStrategies[strategyId]) revert StrategyNotApproved();
        return true;
    }
}
