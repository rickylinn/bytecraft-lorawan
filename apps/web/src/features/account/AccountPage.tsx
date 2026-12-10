import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { CircleAlert, CircleCheck, LoaderCircle } from "lucide-react";
import { useForm } from "react-hook-form";
import { newPassword as passwordRule } from "@bytecraft/shared";
import { z } from "zod";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, api } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { PageHeader } from "@/features/shell/PageHeader";

const passwordForm = z
  .object({
    currentPassword: z
      .string()
      .min(1, "Enter your current password.")
      .max(1024),
    newPassword: passwordRule,
    confirmPassword: z.string(),
  })
  .refine((value) => value.newPassword === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match.",
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ["newPassword"],
    message: "Choose a password different from the current one.",
  });
type PasswordForm = z.infer<typeof passwordForm>;

function PasswordCard() {
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordForm),
    defaultValues: {
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    },
  });
  const change = useMutation({
    mutationFn: ({ currentPassword, newPassword }: PasswordForm) =>
      api("/api/v1/auth/password", {
        method: "POST",
        body: { currentPassword, newPassword },
      }),
    onSuccess: () => form.reset(),
  });
  const errors = form.formState.errors;
  const field = (
    name: keyof PasswordForm,
    label: string,
    autoComplete: string,
  ) => (
    <div className="space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        type="password"
        autoComplete={autoComplete}
        aria-invalid={Boolean(errors[name])}
        aria-describedby={errors[name] ? `${name}-error` : undefined}
        {...form.register(name)}
      />
      {errors[name] && (
        <p id={`${name}-error`} className="text-xs text-destructive">
          {errors[name]?.message}
        </p>
      )}
    </div>
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>
          Updates your ChirpStack password. Your current password is required.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="max-w-sm space-y-4"
          onSubmit={form.handleSubmit((values) => change.mutate(values))}
        >
          {change.isSuccess && (
            <Alert variant="success">
              <CircleCheck />
              <AlertTitle>Password changed.</AlertTitle>
            </Alert>
          )}
          {change.isError && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertTitle>
                {change.error instanceof ApiError && change.error.status < 500
                  ? change.error.message
                  : "The password could not be changed. Check it was not applied before retrying."}
              </AlertTitle>
            </Alert>
          )}
          {field("currentPassword", "Current password", "current-password")}
          {field("newPassword", "New password", "new-password")}
          {field("confirmPassword", "Confirm new password", "new-password")}
          <Button type="submit" disabled={change.isPending}>
            {change.isPending && <LoaderCircle className="animate-spin" />}
            Change password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function AccountPage() {
  const { data: me } = useMe();
  if (!me) return null;
  const expiry = formatTimestamp(me.session.absoluteExpiresAt);
  return (
    <>
      <PageHeader
        title="Account"
        description="Your ChirpStack identity as seen by Bytecraft."
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Profile</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y text-sm">
              <div className="grid grid-cols-[10rem_1fr] gap-3 py-2">
                <dt className="text-muted-foreground">Email or username</dt>
                <dd className="break-all">{me.user.email}</dd>
              </div>
              <div className="grid grid-cols-[10rem_1fr] gap-3 py-2">
                <dt className="text-muted-foreground">Role</dt>
                <dd>
                  {me.user.isAdmin ? (
                    <Badge>Global administrator</Badge>
                  ) : (
                    "Regular user"
                  )}
                </dd>
              </div>
              <div className="grid grid-cols-[10rem_1fr] gap-3 py-2">
                <dt className="text-muted-foreground">Tenant memberships</dt>
                <dd>{me.tenants.length}</dd>
              </div>
              <div className="grid grid-cols-[10rem_1fr] gap-3 py-2">
                <dt className="text-muted-foreground">Session ends</dt>
                <dd>
                  <time
                    dateTime={me.session.absoluteExpiresAt}
                    title={expiry.title}
                  >
                    {expiry.label}
                  </time>{" "}
                  at the latest
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
        <PasswordCard />
      </div>
    </>
  );
}
