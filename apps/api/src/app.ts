import Fastify from "fastify";

export function createApp() {
  const app = Fastify();

  app.get(
    "/api",
    {
      schema: {
        response: {
          200: {
            type: "object",
            required: ["service"],
            properties: { service: { type: "string", const: "bytecraft-api" } },
            additionalProperties: false,
          },
        },
      },
    },
    async () => ({ service: "bytecraft-api" }),
  );

  return app;
}
