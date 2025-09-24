import { DeployFunction } from "hardhat-deploy/types";
import { HardhatRuntimeEnvironment } from "hardhat/types";

const func: DeployFunction = async function (hre: HardhatRuntimeEnvironment) {
  const { deployer } = await hre.getNamedAccounts();
  const { deploy } = hre.deployments;

  const deployedFHECounter = await deploy("DeInsured", {
    from: deployer,
    log: true,
  });

  console.log(`DeInsured contract: `, deployedFHECounter.address);
};
export default func;
func.id = "deploy_DeInsured"; // id required to prevent reexecution
func.tags = ["DeInsured"];
