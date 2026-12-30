// The texts of the landing sections, one file per tool, each with en, fr and ar (shape: ToolLanding.jsx)
import apiToExcel from "./api-to-excel.json";
import combine from "./combine.json";
import compare from "./compare.json";
import excelToJson from "./excel-to-json.json";
import excelToMcp from "./excel-to-mcp.json";
import fakeData from "./fake-data.json";
import jsonStructure from "./json-structure.json";
import mcp from "./mcp.json";
import mcpServer from "./mcp-server.json";
import testApi from "./test-api.json";
import visualizer from "./visualizer.json";

export const CONTENT = {
	"/excel-to-json": excelToJson,
	"/json-structure": jsonStructure,
	"/test-api": testApi,
	"/fake-data": fakeData,
	"/combine": combine,
	"/compare": compare,
	"/api-to-excel": apiToExcel,
	"/mcp": mcp,
	"/excel-to-mcp": excelToMcp,
	"/mcp-server": mcpServer,
	"/visualizer": visualizer,
};
