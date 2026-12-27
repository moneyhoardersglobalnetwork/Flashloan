// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract MockUniswapV3Factory {
    mapping(bytes32 => address) private _pools;

    function setPool(address tokenA, address tokenB, uint24 fee, address pool) external {
        _pools[_key(tokenA, tokenB, fee)] = pool;
    }

    function getPool(address tokenA, address tokenB, uint24 fee) external view returns (address) {
        return _pools[_key(tokenA, tokenB, fee)];
    }

    function _key(address a, address b, uint24 fee) private pure returns (bytes32) {
        address token0;
        address token1;
        if (a < b) {
            token0 = a;
            token1 = b;
        } else {
            token0 = b;
            token1 = a;
        }
        return keccak256(abi.encode(token0, token1, fee));
    }
}

contract MockUniswapV3SwapRouter02 {
    using SafeERC20 for IERC20;

    uint256 public configuredAmountOut;
    bool public spendInput = true;

    function setAmountOut(uint256 amountOut) external {
        configuredAmountOut = amountOut;
    }

    function setSpendInput(bool value) external {
        spendInput = value;
    }

    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params)
        external
        returns (uint256 amountOut)
    {
        if (spendInput) IERC20(params.tokenIn).safeTransferFrom(msg.sender, address(this), params.amountIn);
        amountOut = configuredAmountOut;
        require(amountOut >= params.amountOutMinimum, "TOO_LITTLE_RECEIVED");
        IERC20(params.tokenOut).safeTransfer(params.recipient, amountOut);
    }
}

contract MockDexExecutor {
    using SafeERC20 for IERC20;

    function runSwap(
        address adapter,
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        uint256 minAmountOut,
        uint256 deadline
    ) external returns (uint256) {
        IERC20(tokenIn).forceApprove(adapter, amountIn);
        return ITestUniswapAdapter(adapter).swapExactInputSingle(
            tokenIn, tokenOut, fee, amountIn, minAmountOut, deadline
        );
    }
}

interface ITestUniswapAdapter {
    function swapExactInputSingle(
        address tokenIn,
        address tokenOut,
        uint24 fee,
        uint256 amountIn,
        uint256 amountOutMinimum,
        uint256 deadline
    ) external returns (uint256);
}
