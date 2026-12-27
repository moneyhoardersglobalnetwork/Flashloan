import { expect } from "chai";
import { ethers } from "hardhat";
import { describe, it } from "mocha";

const forkEnabled = Boolean(process.env.BASE_FORK_RPC_URL);
const run = forkEnabled ? describe : describe.skip;

const BASE_POOL_ADDRESSES_PROVIDER = "0xe20fCBdBfFC4Dd138cE8b2E6FBb6CB49777ad64D";
const EXPECTED_BASE_POOL = "0xA238Dd80C259a72e81d7e4664a9801593F98d1c5";
const BASE_USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const BASE_WETH = "0x4200000000000000000000000000000000000006";

run("Aave V3 Base fork smoke checks", function () {
  it("resolves the current Pool from the official Base addresses provider", async function () {
    const network = await ethers.provider.getNetwork();
    expect(network.chainId).to.equal(8453n);

    const provider = await ethers.getContractAt(
      ["function getPool() view returns (address)"],
      BASE_POOL_ADDRESSES_PROVIDER
    );
    const poolAddress = await provider.getPool();
    expect(poolAddress.toLowerCase()).to.equal(EXPECTED_BASE_POOL.toLowerCase());
    expect(await ethers.provider.getCode(poolAddress)).not.to.equal("0x");

    const pool = await ethers.getContractAt(
      [
        "function FLASHLOAN_PREMIUM_TOTAL() view returns (uint128)",
        "function getReservesList() view returns (address[])"
      ],
      poolAddress
    );
    const premium = await pool.FLASHLOAN_PREMIUM_TOTAL();
    const reserves: string[] = await pool.getReservesList();
    expect(premium).to.be.greaterThan(0n);
    expect(reserves.map((address) => address.toLowerCase())).to.include(BASE_USDC.toLowerCase());
    expect(reserves.map((address) => address.toLowerCase())).to.include(BASE_WETH.toLowerCase());
  });
});
