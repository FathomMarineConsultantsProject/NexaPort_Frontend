import { useState } from "react";
import { changeEmail, changePassword } from "../../api/Auth";

const blankPassword = { current_password: "", new_password: "", confirm_password: "" };

export default function SignInSecurity({ user, onEmailChanged }) {
  const [password, setPassword] = useState(blankPassword);
  const [email, setEmail] = useState({ email: "", current_password: "" });
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState({ form: "", error: false, text: "" });

  const run = async (form, work, done) => {
    setBusy(form); setResult({ form: "", error: false, text: "" });
    try {
      const response = await work();
      done(response);
      setResult({ form, error: false, text: response.message });
    } catch (error) {
      setResult({ form, error: true, text: error.response?.data?.message || "This could not be saved. Please try again." });
    } finally { setBusy(""); }
  };

  const savePassword = (event) => {
    event.preventDefault();
    if (password.new_password !== password.confirm_password) { setResult({ form: "password", error: true, text: "Passwords do not match" }); return; }
    run("password", () => changePassword(password), (response) => { localStorage.setItem("np_token", response.token); setPassword(blankPassword); });
  };
  const saveEmail = (event) => {
    event.preventDefault();
    run("email", () => changeEmail(email), (response) => { onEmailChanged(response.data.email); setEmail({ email: "", current_password: "" }); });
  };
  const message = (form) => result.form === form && <div className={`uprofile-message ${result.error ? "error" : "success"}`} role={result.error ? "alert" : "status"}>{result.text}</div>;
  const field = (state, setState, key, label, type, autoComplete) => <label>{label}<input type={type} required value={state[key]} autoComplete={autoComplete} onChange={(event) => setState((current) => ({ ...current, [key]: event.target.value }))} /></label>;

  return <section className="uprofile-card" aria-labelledby="sign-in-security">
    <div className="uprofile-card-heading"><h2 id="sign-in-security">Password</h2><p>Changing it signs you out on every other device.</p></div>
    {message("password")}
    <form className="uprofile-form" onSubmit={savePassword}><div className="uprofile-form-grid">
      {field(password, setPassword, "current_password", "Current password", "password", "current-password")}
      {field(password, setPassword, "new_password", "New password", "password", "new-password")}
      {field(password, setPassword, "confirm_password", "Confirm new password", "password", "new-password")}
    </div><div className="uprofile-form-actions"><button type="submit" className="uprofile-save-btn" disabled={Boolean(busy)}>{busy === "password" ? "Saving…" : "Change password"}</button></div></form>
    {Number(user.role_id) === 1 && <>
      <div className="uprofile-card-heading uprofile-security-email"><h2>Sign-in email</h2><p>Password reset codes go to {user.email}. Use an address you can open.</p></div>
      {message("email")}
      <form className="uprofile-form" onSubmit={saveEmail}><div className="uprofile-form-grid">
        {field(email, setEmail, "email", "New email", "email", "email")}
        {field(email, setEmail, "current_password", "Current password", "password", "current-password")}
      </div><div className="uprofile-form-actions"><button type="submit" className="uprofile-save-btn" disabled={Boolean(busy)}>{busy === "email" ? "Saving…" : "Change email"}</button></div></form>
    </>}
  </section>;
}
