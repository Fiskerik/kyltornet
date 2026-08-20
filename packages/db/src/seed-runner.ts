import { seedDatabase } from "./seed";

seedDatabase()
  .then(() => console.log("Kyltornet-databasen är seedad."))
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
