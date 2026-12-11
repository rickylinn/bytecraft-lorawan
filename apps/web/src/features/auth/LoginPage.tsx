import { zodResolver } from "@hookform/resolvers/zod";
import { loginRequest, meResponse } from "@bytecraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  CircleAlert,
  Info,
  LoaderCircle,
  Lock,
  RadioTower,
  ShieldCheck,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api, setCsrfToken } from "@/lib/api";
import { authSettingsQuery, meQuery } from "@/lib/queries";
import { safeNext } from "@/lib/utils";
import { ThemeToggle } from "@/features/shell/ThemeToggle";
import { Brand, BrandMark } from "@/features/shell/brand";

const HIGHLIGHTS = [
  {
    icon: RadioTower,
    title: "One place for your whole network",
    text: "Gateways, devices, applications and integrations across every tenant.",
  },
  {
    icon: Activity,
    title: "Live visibility",
    text: "Frames, events and network health as they happen.",
  },
  {
    icon: ShieldCheck,
    title: "Access you can trust",
    text: "Every action runs with your own ChirpStack permissions.",
  },
];

function loginMessage(error: unknown) {
  if (!(error instanceof ApiError)) return "Sign-in failed. Try again.";
  if (error.code === "INVALID_CREDENTIALS") return error.message;
  if (error.code === "LIMIT_EXCEEDED") return error.message;
  if (error.code === "OFFLINE" || error.status >= 502)
    return "The ChirpStack server is not reachable. Try again shortly.";
  return "Sign-in failed. Try again.";
}

export function LoginPage() {
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const existing = useQuery({ ...meQuery, retry: false });
  const settings = useQuery({ ...authSettingsQuery, retry: false });
  const form = useForm({
    resolver: zodResolver(loginRequest),
    defaultValues: { email: "", password: "" },
  });
  const login = useMutation({
    mutationFn: (values: { email: string; password: string }) =>
      api("/api/v1/auth/login", {
        method: "POST",
        body: values,
        schema: meResponse,
      }),
    onSuccess: (me) => {
      // A new identity never sees cached data from a previous one.
      queryClient.clear();
      setCsrfToken(me.session.csrfToken);
      queryClient.setQueryData(meQuery.queryKey, me);
      void navigate(next, { replace: true });
    },
    onError: () => form.resetField("password"),
  });

  if (existing.data) return <Navigate to={next} replace />;

  const federated =
    settings.data?.openIdConnect.enabled || settings.data?.oauth2.enabled;
  const errors = form.formState.errors;

  return (
    <div className="grid min-h-svh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside
        aria-label="About ByteCraft"
        className="relative hidden overflow-hidden bg-[linear-gradient(140deg,#0a5f56_0%,#0d4f6e_45%,#16357a_100%)] p-12 text-white lg:flex lg:flex-col"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 400 400"
          className="pointer-events-none absolute -right-24 -bottom-24 size-[34rem] opacity-[0.12]"
        >
          {[60, 110, 160, 210, 260].map((r) => (
            <circle
              key={r}
              cx="400"
              cy="400"
              r={r}
              fill="none"
              stroke="white"
              strokeWidth="14"
            />
          ))}
        </svg>
        <div className="flex items-center gap-3">
          <BrandMark className="size-10 ring-1 ring-white/25 rounded-[0.625rem]" />
          <span className="text-xl font-semibold tracking-tight">
            ByteCraft
          </span>
        </div>
        <div className="relative my-auto max-w-md py-12">
          <p className="text-3xl leading-tight font-semibold tracking-tight text-balance">
            Run your LoRaWAN network with clarity and control.
          </p>
          <ul className="mt-10 space-y-6">
            {HIGHLIGHTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-white/12 ring-1 ring-white/20">
                  <Icon aria-hidden="true" className="size-5" />
                </span>
                <span>
                  <span className="block font-medium">{title}</span>
                  <span className="mt-0.5 block text-sm text-white/85">
                    {text}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm text-white/80">
          Management console for ChirpStack v4
        </p>
      </aside>

      <div className="flex min-h-svh flex-col bg-background">
        <header className="flex items-center justify-between px-6 py-5 sm:px-10">
          <Brand className="lg:invisible" />
          <ThemeToggle />
        </header>
        <main className="flex flex-1 items-center justify-center px-6 pb-16 sm:px-10">
          <div className="w-full max-w-sm">
            <h1 className="text-2xl font-semibold tracking-tight">
              Welcome back
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Sign in to your ByteCraft workspace.
            </p>
            <form
              noValidate
              className="mt-8 space-y-5"
              onSubmit={form.handleSubmit((values) => login.mutate(values))}
            >
              {login.isError && (
                <Alert variant="destructive">
                  <CircleAlert />
                  <AlertTitle>{loginMessage(login.error)}</AlertTitle>
                </Alert>
              )}
              <div className="space-y-2">
                <Label htmlFor="email">Email or username</Label>
                <Input
                  id="email"
                  autoComplete="username"
                  autoFocus
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? "email-error" : undefined}
                  {...form.register("email")}
                />
                {errors.email && (
                  <p id="email-error" className="text-xs text-destructive">
                    Enter your email or username.
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={
                    errors.password ? "password-error" : undefined
                  }
                  {...form.register("password")}
                />
                {errors.password && (
                  <p id="password-error" className="text-xs text-destructive">
                    Enter your password.
                  </p>
                )}
              </div>
              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={login.isPending}
              >
                {login.isPending && <LoaderCircle className="animate-spin" />}
                Sign in
              </Button>
            </form>
            <p className="mt-6 flex items-center gap-2 text-xs text-muted-foreground">
              <Lock aria-hidden="true" className="size-3.5 shrink-0" />
              Sign in with your ChirpStack credentials.
            </p>
            {federated && (
              <Alert className="mt-4">
                <Info />
                <AlertTitle>Single sign-on is configured upstream</AlertTitle>
                <AlertDescription>
                  ByteCraft does not support federated sign-in yet. Use a
                  ChirpStack password account.
                </AlertDescription>
              </Alert>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
