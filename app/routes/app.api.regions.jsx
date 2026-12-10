import prisma from "../db.server";
import { authenticateMaster } from "../master.server";
import { regionsApi } from "../utils/regions.server";
export const loader = (args) =>
  regionsApi(authenticateMaster, prisma).loader(args);
export const action = (args) =>
  regionsApi(authenticateMaster, prisma).action(args);
