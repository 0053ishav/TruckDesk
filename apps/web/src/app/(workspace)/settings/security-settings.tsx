"use client";

import {useState,type FormEvent} from "react";
import {useClerk,useReverification,useUser} from "@clerk/nextjs";

const inputClass="h-10 w-full rounded-lg border border-td-line-strong bg-td-input px-3 text-sm text-td-text-strong outline-none focus:border-td-primary focus:ring-2 focus:ring-td-focus";

export function SecuritySettings(){
  const {isLoaded,isSignedIn,user}=useUser();
  const {signOut}=useClerk();
  const [currentPassword,setCurrentPassword]=useState("");
  const [newPassword,setNewPassword]=useState("");
  const [confirmPassword,setConfirmPassword]=useState("");
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const updatePassword=useReverification(async({currentPassword,newPassword}:{currentPassword:string;newPassword:string})=>{
    if(!user)throw new Error("Your session is not ready. Refresh and try again.");
    return user.updatePassword({currentPassword,newPassword,signOutOfOtherSessions:true});
  });

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    setMessage("");
    setError("");
    if(newPassword.length<15){setError("Your new password must be at least 15 characters.");return;}
    if(newPassword!==confirmPassword){setError("The new passwords do not match.");return;}
    setPending(true);
    try{
      await updatePassword({currentPassword,newPassword});
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setMessage("Password updated. Other active sessions have been signed out.");
    }catch(err){
      setError(err instanceof Error?err.message:"Could not update your password. Check your current password and try again.");
    }finally{
      setPending(false);
    }
  }

  return <section id="security" className="rounded-2xl border border-td-line bg-td-surface p-5 sm:p-6">
    <div className="flex items-start gap-3">
      <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-td-primary-soft text-td-primary" aria-hidden="true">🔒</div>
      <div><h2 className="text-base font-extrabold text-td-text-strong">Security</h2><p className="mt-1 text-xs leading-5 text-td-muted">Manage your sign-in password. Password changes are handled securely by Clerk.</p></div>
    </div>
    {!isLoaded?<p className="mt-5 text-sm text-td-muted">Loading account security…</p>:!isSignedIn||!user?<p className="mt-5 text-sm text-td-muted">Sign in again to manage your password.</p>:<form onSubmit={submit} className="mt-5 max-w-xl space-y-4">
      <label className="grid gap-1.5 text-xs font-semibold text-td-text">Current password<input className={inputClass} type="password" autoComplete="current-password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)} required disabled={pending}/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-xs font-semibold text-td-text">New password<input className={inputClass} type="password" autoComplete="new-password" minLength={15} value={newPassword} onChange={e=>setNewPassword(e.target.value)} required disabled={pending}/></label>
        <label className="grid gap-1.5 text-xs font-semibold text-td-text">Confirm new password<input className={inputClass} type="password" autoComplete="new-password" minLength={15} value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} required disabled={pending}/></label>
      </div>
      <p className="text-[11px] leading-5 text-td-muted">Use at least 15 characters. Choose a password you do not use on other websites. For your protection, other active sessions will be signed out after the change.</p>
      {error?<p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-600">{error}</p>:null}
      {message?<p role="status" className="rounded-lg border border-td-primary/30 bg-td-primary-soft px-3 py-2 text-xs text-td-text">{message}</p>:null}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending||!currentPassword||!newPassword||!confirmPassword} className="min-h-10 rounded-lg bg-td-primary px-4 text-xs font-extrabold text-td-primary-text disabled:cursor-not-allowed disabled:opacity-60">{pending?"Updating password…":"Update password"}</button>
        <button type="button" disabled={pending} onClick={()=>signOut({redirectUrl:"/login"})} className="min-h-10 rounded-lg border border-td-line-strong px-4 text-xs font-bold text-td-text hover:bg-td-subtle disabled:opacity-60">Forgot current password?</button>
      </div>
      <p className="text-[11px] text-td-muted">If you forgot your current password, sign out and use “Forgot password?” on the login screen to verify your email and reset it.</p>
    </form>}
  </section>;
}
