export const WORKSPACE_LABELS = { 1: "Super Admin", 2: "Consultant", 3: "Client", 4: "Maritime Company", 5: "Procurement", 6: "Basic account" };
// The basic account (6) is only the starting point, so it is not offered once a real workspace exists.
export const workspaceRoles = (user) => {
  const roles = [...new Set((user?.roles || [user?.role_id]).map(Number))].filter((role) => Object.hasOwn(WORKSPACE_LABELS, role));
  const real = roles.filter((role) => role !== 6);
  return real.length ? real : roles;
};
// A session still on the basic account, although a real workspace has been approved.
export const needsWorkspaceSwitch = (user) => Number(user?.role_id) === 6 && !workspaceRoles(user).includes(6);
export const hasMultipleRoles = (user) => workspaceRoles(user).length > 1;
import { postRegistrationV2 } from "./postRegistrationRollout.js";
export const workspaceDestination = (user) => Number(user?.role_id) === 6 ? (postRegistrationV2 ? "/dashboard" : "/onboarding") : Number(user?.role_id) === 5 ? "/procurement/overview" : user?.account_type === "professional_claim_pending"
  ? "/professional-claims" : Number(user?.role_id) === 4 && user?.company_claim_status === "pending"
    ? "/company-claims" : Number(user?.role_id) === 3 && user?.verification_status !== "approved"
      ? "/client-verification-status" : "/dashboard";
export const loginDestination = (user) => hasMultipleRoles(user) || needsWorkspaceSwitch(user) ? "/choose-workspace" : workspaceDestination(user);
export const canSelectRole = (user, role) => Number.isInteger(role) && workspaceRoles(user).includes(role);

export async function selectWorkspace(user, role, switchRole, storage) {
  if (!canSelectRole(user, role)) throw new Error("This workspace is not assigned to your account.");
  const response = await switchRole(role);
  if (!response.token || Number(response.user?.role_id) !== role || !canSelectRole(response.user, role)) {
    throw new Error("Unable to establish the selected workspace.");
  }
  storage.setItem("np_token", response.token);
  storage.setItem("np_user", JSON.stringify(response.user));
  return workspaceDestination(response.user);
}
