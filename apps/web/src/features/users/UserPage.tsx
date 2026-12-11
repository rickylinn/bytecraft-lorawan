import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { newPassword, userDetail } from "@bytecraft/shared";
import type { UserDetail } from "@bytecraft/shared";
import { CircleCheck, LoaderCircle, Trash2 } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { keys, useMe, userQuery } from "@/lib/queries";
import { formatTimestamp } from "@/lib/utils";
import { Field, ToggleRow, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import {
  AccessDenied,
  PageSkeleton,
  QueryFailure,
} from "@/features/status/states";

const profileForm = z.object({
  email: z
    .string()
    .trim()
    .min(1, "Enter an email address.")
    .max(320)
    .regex(/^\S+$/, "Remove spaces."),
  note: z.string().max(2000, "Use at most 2000 characters."),
  isAdmin: z.boolean(),
  isActive: z.boolean(),
});
type ProfileForm = z.infer<typeof profileForm>;

const passwordForm = z
  .object({
    password: newPassword,
    confirm: z.string(),
  })
  .refine((value) => value.password === value.confirm, {
    path: ["confirm"],
    message: "The passwords do not match.",
  });
type PasswordForm = z.infer<typeof passwordForm>;

export function UserPage() {
  const { userId = "" } = useParams();
  const { data: me } = useMe();
  const user = useQuery({
    ...userQuery(userId),
    enabled: Boolean(me?.user.isAdmin),
  });
  if (!me) return null;
  if (!me.user.isAdmin) return <AccessDenied />;
  if (user.isPending) return <PageSkeleton />;
  if (user.isError)
    return (
      <QueryFailure error={user.error} onRetry={() => void user.refetch()} />
    );
  return (
    <UserEditor
      key={user.data.id}
      user={user.data}
      isSelf={user.data.id === me.user.id}
    />
  );
}

function UserEditor({ user, isSelf }: { user: UserDetail; isSelf: boolean }) {
  const queryClient = useQueryClient();
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileForm),
    defaultValues: {
      email: user.email,
      note: user.note,
      isAdmin: user.isAdmin,
      isActive: user.isActive,
    },
  });
  const save = useMutation({
    mutationFn: (values: ProfileForm) =>
      api(`/api/v1/users/${user.id}`, {
        method: "PATCH",
        body: values,
        schema: userDetail,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(keys.user(user.id), updated);
      form.reset({
        email: updated.email,
        note: updated.note,
        isAdmin: updated.isAdmin,
        isActive: updated.isActive,
      });
      void queryClient.invalidateQueries({ queryKey: keys.users });
    },
  });
  const errors = form.formState.errors;
  return (
    <>
      <UnsavedChangesGuard dirty={form.formState.isDirty} />
      <PageHeader
        crumbs={[
          { label: "Administration" },
          { label: "Users", to: "/admin/users" },
          { label: user.email },
        ]}
        title={user.email}
        description={`Created ${formatTimestamp(user.createdAt).label}`}
        actions={!isSelf && <DeleteUser id={user.id} email={user.email} />}
      />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            {isSelf && (
              <CardDescription>
                This is your account. You cannot remove your own administrator
                rights or deactivate it; change your password from{" "}
                <Link
                  to="/account"
                  className="text-primary underline underline-offset-4"
                >
                  your account page
                </Link>
                .
              </CardDescription>
            )}
          </CardHeader>
          <CardContent>
            <form
              noValidate
              className="space-y-4"
              onSubmit={form.handleSubmit((values) => save.mutate(values))}
            >
              <MutationError error={save.error} />
              {save.isSuccess && !form.formState.isDirty && (
                <Alert variant="success">
                  <CircleCheck />
                  <AlertTitle>Changes saved.</AlertTitle>
                </Alert>
              )}
              <Field
                id="email"
                label="Email or username"
                required
                error={errors.email?.message}
              >
                <Input
                  id="email"
                  autoComplete="off"
                  {...describedBy("email", errors.email?.message)}
                  {...form.register("email")}
                />
              </Field>
              <Field id="note" label="Note" error={errors.note?.message}>
                <Textarea
                  id="note"
                  maxLength={2000}
                  {...describedBy("note", errors.note?.message)}
                  {...form.register("note")}
                />
              </Field>
              <Controller
                control={form.control}
                name="isActive"
                render={({ field }) => (
                  <ToggleRow
                    id="isActive"
                    label="Active"
                    description="Inactive users cannot sign in, and their sessions end."
                    control={
                      <Switch
                        id="isActive"
                        checked={field.value}
                        disabled={isSelf}
                        onCheckedChange={field.onChange}
                      />
                    }
                  />
                )}
              />
              <Controller
                control={form.control}
                name="isAdmin"
                render={({ field }) => (
                  <ToggleRow
                    id="isAdmin"
                    label="Global administrator"
                    description="Full control of every tenant, user and setting."
                    control={
                      <Switch
                        id="isAdmin"
                        checked={field.value}
                        disabled={isSelf}
                        onCheckedChange={field.onChange}
                      />
                    }
                  />
                )}
              />
              <div className="flex gap-2">
                <Button
                  type="submit"
                  disabled={!form.formState.isDirty || save.isPending}
                >
                  {save.isPending && <LoaderCircle className="animate-spin" />}
                  Save changes
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!form.formState.isDirty || save.isPending}
                  onClick={() => form.reset()}
                >
                  Reset
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
        {!isSelf && <SetPassword id={user.id} />}
      </div>
    </>
  );
}

function SetPassword({ id }: { id: string }) {
  const form = useForm<PasswordForm>({
    resolver: zodResolver(passwordForm),
    defaultValues: { password: "", confirm: "" },
  });
  const set = useMutation({
    mutationFn: ({ password }: PasswordForm) =>
      api(`/api/v1/users/${id}/password`, {
        method: "POST",
        body: { password },
      }),
    onSuccess: () => form.reset(),
  });
  const errors = form.formState.errors;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Set password</CardTitle>
        <CardDescription>
          Replaces the user&apos;s password. Share the new one through a secure
          channel.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => set.mutate(values))}
        >
          <MutationError error={set.error} />
          {set.isSuccess && (
            <Alert variant="success">
              <CircleCheck />
              <AlertTitle>Password updated.</AlertTitle>
            </Alert>
          )}
          <Field
            id="new-password"
            label="New password"
            required
            error={errors.password?.message}
          >
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              {...describedBy("new-password", errors.password?.message)}
              {...form.register("password", { onChange: () => set.reset() })}
            />
          </Field>
          <Field
            id="confirm-password"
            label="Confirm new password"
            required
            error={errors.confirm?.message}
          >
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              {...describedBy("confirm-password", errors.confirm?.message)}
              {...form.register("confirm")}
            />
          </Field>
          <Button type="submit" disabled={set.isPending}>
            {set.isPending && <LoaderCircle className="animate-spin" />}
            Set password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function DeleteUser({ id, email }: { id: string; email: string }) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () => api(`/api/v1/users/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      setOpen(false);
      queryClient.removeQueries({ queryKey: keys.user(id) });
      void queryClient.invalidateQueries({ queryKey: keys.users });
      void navigate("/admin/users", { replace: true });
    },
  });
  return (
    <>
      <Button
        variant="outline"
        className="text-destructive"
        onClick={() => {
          remove.reset();
          setOpen(true);
        }}
      >
        <Trash2 /> Delete user
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Delete this user?"
        description={
          <>
            <p>
              ChirpStack deletes the account{" "}
              <strong className="text-foreground">{email}</strong> and all of
              its tenant memberships.
            </p>
            <p>This cannot be undone.</p>
          </>
        }
        confirmText={email}
        confirmLabel="Delete user"
        pending={remove.isPending}
        error={<MutationError error={remove.error} />}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}
