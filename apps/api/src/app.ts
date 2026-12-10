import Fastify from "fastify";
import { ChirpStackError } from "@bytecraft/chirpstack-client";
import type { ChirpStackClient } from "@bytecraft/chirpstack-client";

export function createApp(upstream: Pick<ChirpStackClient, "check" | "close">) {
  const app = Fastify();
  app.addHook("onClose", async () => upstream.close());

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ChirpStackError) {
      return reply.code(error.statusCode).send({
        error: {
          code: error.code,
          message: error.message,
          requestId: request.id,
        },
      });
    }
    const upstreamStatus =
      error instanceof Error && "statusCode" in error
        ? error.statusCode
        : undefined;
    const httpStatus =
      typeof upstreamStatus === "number" &&
      Number.isInteger(upstreamStatus) &&
      upstreamStatus >= 400 &&
      upstreamStatus < 500
        ? upstreamStatus
        : 500;
    const invalid = httpStatus < 500;
    return reply.code(httpStatus).send({
      error: {
        code: invalid ? "VALIDATION_ERROR" : "INTERNAL_ERROR",
        message: invalid
          ? "The request is invalid."
          : "The operation could not be completed.",
        requestId: request.id,
      },
    });
  });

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

  app.get("/health/live", async (_request, reply) => {
    return reply.header("Cache-Control", "no-store").send({ status: "alive" });
  });

  app.get("/health/ready", async (_request, reply) => {
    reply.header("Cache-Control", "no-store");
    const controller = new AbortController();
    const cancel = () => controller.abort();
    reply.raw.once("close", cancel);
    try {
      await upstream.check({ signal: controller.signal });
      return reply.send({ status: "ready" });
    } catch (error) {
      if (!(error instanceof ChirpStackError)) throw error;
      return reply.code(503).send({ status: "unavailable" });
    } finally {
      reply.raw.removeListener("close", cancel);
    }
  });

  return app;
}
