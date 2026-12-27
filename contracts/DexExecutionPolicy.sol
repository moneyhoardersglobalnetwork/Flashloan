// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

/// @title DexExecutionPolicy
/// @notice Fail-closed allowlist for the first DEX adapter integration milestone.
/// @dev This contract validates venue identities and the outer function selector only.
///      A typed adapter MUST decode and validate every calldata field before calling
///      a router. This contract deliberately does not perform arbitrary external calls.
contract DexExecutionPolicy is Ownable, Pausable {
    uint256 public constant MAX_CALLDATA_BYTES = 4096;

    mapping(address => bool) public approvedRouters;
    mapping(address => bool) public approvedPools;
    mapping(address => bool) public approvedTokens;
    mapping(address => mapping(bytes4 => bool)) public approvedSelectors;

    error ZeroAddress();
    error InvalidSelector();
    error AddressHasNoCode();
    error RouterNotApproved();
    error PoolNotApproved();
    error TokenNotApproved();
    error SelectorNotApproved();
    error InvalidSwapBounds();
    error InvalidCalldataLength();
    error IdenticalTokens();

    event RouterUpdated(address indexed router, bool allowed);
    event PoolUpdated(address indexed pool, bool allowed);
    event TokenUpdated(address indexed token, bool allowed);
    event SelectorUpdated(address indexed router, bytes4 indexed selector, bool allowed);

    constructor(address initialOwner) Ownable(initialOwner) {
        if (initialOwner == address(0)) revert ZeroAddress();
    }

    function setRouter(address router, bool allowed) external onlyOwner {
        if (router == address(0)) revert ZeroAddress();
        if (allowed && router.code.length == 0) revert AddressHasNoCode();
        approvedRouters[router] = allowed;
        emit RouterUpdated(router, allowed);
    }

    function setPool(address pool, bool allowed) external onlyOwner {
        if (pool == address(0)) revert ZeroAddress();
        if (allowed && pool.code.length == 0) revert AddressHasNoCode();
        approvedPools[pool] = allowed;
        emit PoolUpdated(pool, allowed);
    }

    function setToken(address token, bool allowed) external onlyOwner {
        if (token == address(0)) revert ZeroAddress();
        if (allowed && token.code.length == 0) revert AddressHasNoCode();
        approvedTokens[token] = allowed;
        emit TokenUpdated(token, allowed);
    }

    function setSelector(address router, bytes4 selector, bool allowed) external onlyOwner {
        if (router == address(0)) revert ZeroAddress();
        if (selector == bytes4(0)) revert InvalidSelector();
        if (allowed && !approvedRouters[router]) revert RouterNotApproved();
        approvedSelectors[router][selector] = allowed;
        emit SelectorUpdated(router, selector, allowed);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }

    /// @notice Validates the outer venue envelope for a single swap.
    /// @dev The typed adapter remains responsible for decoding and checking the
    ///      router-specific calldata, including exact tokens, amounts, recipient,
    ///      deadline, fee tier, and any path encoding.
    function validateSwap(
        address router,
        address pool,
        address tokenIn,
        address tokenOut,
        uint256 amountIn,
        uint256 minAmountOut,
        bytes calldata data
    ) external view whenNotPaused returns (bool) {
        if (router == address(0) || pool == address(0) || tokenIn == address(0) || tokenOut == address(0)) {
            revert ZeroAddress();
        }
        if (router.code.length == 0 || pool.code.length == 0) revert AddressHasNoCode();
        if (!approvedRouters[router]) revert RouterNotApproved();
        if (!approvedPools[pool]) revert PoolNotApproved();
        if (!approvedTokens[tokenIn] || !approvedTokens[tokenOut]) revert TokenNotApproved();
        if (tokenIn == tokenOut) revert IdenticalTokens();
        if (amountIn == 0 || minAmountOut == 0) revert InvalidSwapBounds();
        if (data.length < 4 || data.length > MAX_CALLDATA_BYTES) revert InvalidCalldataLength();

        bytes4 selector;
        assembly {
            selector := calldataload(data.offset)
        }
        if (!approvedSelectors[router][selector]) revert SelectorNotApproved();
        return true;
    }
}
