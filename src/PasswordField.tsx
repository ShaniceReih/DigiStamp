import { useId, useState } from 'react'

export default function PasswordField({label,value,onChange,newPassword=false,required=true}:{label:string;value:string;onChange:(value:string)=>void;newPassword?:boolean;required?:boolean}) {
  const [visible,setVisible]=useState(false)
  const id=useId()
  return <div className="password-control"><label htmlFor={id}>{label}</label><div className="password-input-row"><input id={id} type={visible?'text':'password'} value={value} onChange={event=>onChange(event.target.value)} required={required} maxLength={newPassword?128:1024} autoComplete={newPassword?'new-password':'current-password'} /><button className="text-button" type="button" aria-controls={id} aria-pressed={visible} onClick={()=>setVisible(current=>!current)}>{visible?'Hide':'Show'}</button></div></div>
}
