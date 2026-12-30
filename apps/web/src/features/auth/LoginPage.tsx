import { zodResolver } from "@hookform/resolvers/zod";
import { loginRequest, meResponse } from "@bytecraft/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, Info, LoaderCircle } from "lucide-react";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api, setCsrfToken } from "@/lib/api";
import { authSettingsQuery, meQuery } from "@/lib/queries";
import { safeNext } from "@/lib/utils";
import { AppearanceSettings } from "@/features/shell/AppearanceSettings";
import { Brand } from "@/features/shell/brand";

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
    <div className="flex min-h-svh flex-col">
      <header className="flex h-(--bar) items-center justify-between border-b bg-card px-(--gutter)">
        <Brand />
        <AppearanceSettings />
      </header>
      <main className="flex flex-1 items-start justify-center px-(--gutter) py-[clamp(24px,10vh,112px)]">
        <Card className="w-full max-w-[440px]">
          <h1 className="flex min-h-[50px] items-center border-b px-4 text-base font-[650] tracking-[-0.25px]">
            Sign in
          </h1>
          <div className="p-4">
            <p className="text-xs leading-relaxed text-soft">
              Use your ChirpStack account. Your permissions come from
              ChirpStack.
            </p>
            <form
              noValidate
              className="mt-4 space-y-4"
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
                className="w-full"
                disabled={login.isPending}
              >
                {login.isPending && <LoaderCircle className="animate-spin" />}
                Sign in
              </Button>
            </form>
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
        </Card>
      </main>
    </div>
  );
}
