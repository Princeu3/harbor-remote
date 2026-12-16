const $=id=>document.getElementById(id)

export function validAddress(host) {
  const parts=host.split('.')
  return parts.length===4 && parts.every(n=>/^(0|[1-9][0-9]{0,2})$/.test(n)&&Number(n)<=255)
    && parts[0]==='100' && Number(parts[1])>=64 && Number(parts[1])<=127
}

export function library(native) {
  if(!native){
    $('route').textContent='Web bridge · '+location.hostname
    return
  }
  $('address').hidden=false
  $('route').textContent='Keep Tailscale connected on both devices.'
  $('host').required=true
  const post=(type,profile={})=>native.postMessage({...profile,type,id:'library'})
  function select(profile){
    $('host').value=profile.host
    $('username').value=profile.username
    $('password').value=''
    $('library').close()
    $('password').focus()
  }
  window.harborProfiles=profiles=>{
    const list=$('list')
    list.replaceChildren()
    for(const profile of profiles){
      const row=document.createElement('div'),use=document.createElement('button'),remove=document.createElement('button')
      row.className='pair'
      use.textContent=profile.label
      const detail=document.createElement('small')
      detail.textContent=profile.username+' · '+profile.host
      use.append(detail)
      use.onclick=()=>select(profile)
      remove.textContent='Remove'
      remove.setAttribute('aria-label','Remove '+profile.label)
      remove.onclick=()=>post('forget',profile)
      row.append(use,remove)
      list.append(row)
    }
  }
  $('saved').onclick=()=>{
    $('password').value=''
    $('addressBook').value=$('host').value.trim()
    $('account').value=$('username').value.trim()
    $('label').value=''
    $('problem').textContent=''
    $('library').showModal()
    post('library')
  }
  $('closeLibrary').onclick=()=>$('library').close()
  $('store').onsubmit=e=>{
    e.preventDefault()
    const profile={host:$('addressBook').value.trim(),username:$('account').value.trim(),label:$('label').value.trim()}
    if(!validAddress(profile.host)||!profile.username||!profile.label||new TextEncoder().encode(profile.username).length>63){
      $('problem').textContent='Check the name, Tailscale IPv4 address and username.'
      return
    }
    post('save',profile)
    select(profile)
  }
}
