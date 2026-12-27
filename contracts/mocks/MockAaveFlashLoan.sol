// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface IMockFlashLoanReceiver {
    function executeOperation(address asset, uint256 amount, uint256 premium, address initiator, bytes calldata params)
        external
        returns (bool);
}

contract MockFlashToken is ERC20 {
    constructor() ERC20("Mock Flash Asset", "MFA") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockPoolAddressesProvider {
    address private immutable _pool;
    constructor(address pool_) { _pool = pool_; }
    function getPool() external view returns (address) { return _pool; }
}

contract MockAavePool {
    using SafeERC20 for IERC20;
    uint256 public immutable premium;
    bool public skipRepayment;

    constructor(uint256 premium_) { premium = premium_; }

    function setSkipRepayment(bool skip) external {
        skipRepayment = skip;
    }

    function flashLoanSimple(address receiver, address asset, uint256 amount, bytes calldata params, uint16)
        external
    {
        IERC20(asset).safeTransfer(receiver, amount);
        bool ok = IMockFlashLoanReceiver(receiver).executeOperation(asset, amount, premium, msg.sender, params);
        require(ok, "CALLBACK_FAILED");
        if (!skipRepayment) {
            IERC20(asset).safeTransferFrom(receiver, address(this), amount + premium);
        }
    }
}

contract MockStrategyExecutor {
    using SafeERC20 for IERC20;
    uint256 public immutable extraReturn;
    constructor(uint256 extraReturn_) { extraReturn = extraReturn_; }

    function execute(address asset, uint256 amount, bytes calldata) external {
        IERC20 token = IERC20(asset);
        token.safeTransferFrom(msg.sender, address(this), amount);
        token.safeTransfer(msg.sender, amount + extraReturn);
    }
}
