import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createdResponse } from "@bytecraft/shared";
import { LoaderCircle } from "lucide-react";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { keys, useMe } from "@/lib/queries";
import { Field, ToggleRow, describedBy } from "@/features/forms/Field";
import { MutationError } from "@/features/forms/MutationError";
import { UnsavedChangesGuard } from "@/features/forms/useUnsavedChanges";
import { PageHeader } from "@/features/shell/PageHeader";
import { AccessDenied } from "@/features/status/states";

const createForm = z
  .object({
    email: z.email("Enter a valid email address.").max(320),
    password: z.string().min(1, "Enter a password.").max(1024),
    confirmPassword: z.string(),
    note: z.string().max(2000, "Use at most 2000 characters."),
    isAdmin: z.boolean(),
    isActive: z.boolean(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    path: ["confirmPassword"],
    message: "The passwords do not match.",
  });
type CreateForm = z.infer<typeof createForm>;

export function UserCreatePage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const form = useForm<CreateForm>({
    resolver: zodResolver(createForm),
    defaultValues: {
      email: "",
      password: "",
      confirmPassword: "",
      note: "",
      isAdmin: false,
      isActive: true,
    },
  });
  const create = useMutation({
    mutationFn: ({ email, password, note, isAdmin, isActive }: CreateForm) =>
      api("/api/v1/users", {
        method: "POST",
        body: { email, password, note, isAdmin, isActive },
        schema: createdResponse,
      }),
    onSuccess: () => {
      form.reset(form.getValues());
      void queryClient.invalidateQueries({ queryKey: keys.users });
    },
  });
  useEffect(() => {
    if (create.data && !form.formState.isDirty)
      void navigate(`/admin/users/${create.data.id}`);
  }, [create.data, form.formState.isDirty, navigate]);

  if (!me) return null;
  if (!me.user.isAdmin) return <AccessDenied />;
  const errors = form.formState.errors;
  return (
    <>
      <UnsavedChangesGuard
        dirty={form.formState.isDirty && !create.isSuccess}
      />
      <PageHeader
        crumbs={[
          { label: "Administration" },
          { label: "Users", to: "/admin/users" },
          { label: "Create" },
        ]}
        title="Create user"
        description="Creates a ChirpStack account. Add it to tenants from each tenant's user page."
      />
      <Card className="max-w-xl">
        <CardContent className="pt-6">
          <form
            noValidate
            className="space-y-4"
            onSubmit={form.handleSubmit((values) => create.mutate(values))}
          >
            <MutationError error={create.error} />
            <Field
              id="email"
              label="Email address"
              required
              error={errors.email?.message}
            >
              <Input
                id="email"
                type="email"
                autoComplete="off"
                {...describedBy("email", errors.email?.message)}
                {...form.register("email")}
              />
            </Field>
            <Field
              id="password"
              label="Initial password"
              required
              error={errors.password?.message}
              help="Share it with the user through a secure channel. Bytecraft does not keep it."
            >
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                {...describedBy("password", errors.password?.message, true)}
                {...form.register("password")}
              />
            </Field>
            <Field
              id="confirmPassword"
              label="Confirm password"
              required
              error={errors.confirmPassword?.message}
            >
              <Input
                id="confirmPassword"
                type="password"
                autoComplete="new-password"
                {...describedBy(
                  "confirmPassword",
                  errors.confirmPassword?.message,
                )}
                {...form.register("confirmPassword")}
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
                  description="Inactive users cannot sign in."
                  control={
                    <Switch
                      id="isActive"
                      checked={field.value}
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
                  description="Full control of every tenant, user and setting on this ChirpStack server."
                  control={
                    <Switch
                      id="isAdmin"
                      checked={field.value}
                      onCheckedChange={field.onChange}
                    />
                  }
                />
              )}
            />
            <div className="flex gap-2">
              <Button type="submit" disabled={create.isPending}>
                {create.isPending && <LoaderCircle className="animate-spin" />}
                Create user
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void navigate("/admin/users")}
              >
                Cancel
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </>
  );
}
