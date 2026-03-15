const { DynamicTool } = require("langchain/tools");
const { Calculator } = require("langchain/tools/calculator");

const tools = [
  // Calculator
  new Calculator(),

  // GitHub — search repos
  new DynamicTool({
    name: "github_search",
    description: "Search GitHub repositories",
    func: async (query) => {
      const res = await fetch(
        `https://api.github.com/search/repositories?q=${query}`
      );
      const data = await res.json();
      return data.items
        .slice(0, 3)
        .map((r) => `${r.full_name}: ${r.description}`)
        .join("\n");
    },
  }),

  // Wikipedia
  new DynamicTool({
    name: "wikipedia",
    description: "Get Wikipedia summary for a topic",
    func: async (query) => {
      const res = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${query}`
      );
      const data = await res.json();
      return data.extract || "Not found";
    },
  }),
];

module.exports = tools;
