import { deployEthereumForkContracts } from "./deploy-ethereum-fork-contracts";

async function main() {
  const deployed = await deployEthereumForkContracts();
  console.log("Ethereum mainnet-fork execution contracts deployed:");
  console.log(JSON.stringify(deployed, null, 2));
  console.log("\nSet VITE_ETHEREUM_FLASH_ENGINE_ADDRESS to the engine address above in your local .env, then restart Vite.");
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
