let code='';
const $=s=>document.querySelector(s);
let authHeaders=()=>({'Authorization':'Bearer '+code});
async function load(){
  const r=await fetch('/api/admin/orders',{headers:authHeaders()});
  if(!r.ok){$('#orders').textContent='Session expirée.';return}
  const orders=await r.json();
  $('#orders').innerHTML=orders.map(o=>'<article class="order-card"><h3>COMMANDE #'+o.id+' — '+o.total+' $</h3><p><b>'+o.name+'</b><br>'+o.phone+' · '+(o.email||'')+'<br>'+(o.address||'')+'<br>'+o.items.map(i=>i.name+' × '+i.qty).join('<br>')+'<br>Reçue : '+new Date(o.created_at).toLocaleString('fr-CA')+'</p><div class="order-actions"><select data-status="'+o.id+'">'+['À confirmer','Confirmée','En préparation','Expédiée','Terminée','Annulée'].map(s=>'<option '+(s===o.status?'selected':'')+'>'+s+'</option>').join('')+'</select><button data-save="'+o.id+'">ENREGISTRER</button><button data-delete="'+o.id+'">SUPPRIMER</button></div></article>').join('')||'<p>Aucune commande pour le moment.</p>';
}
$('#login-btn').onclick=async()=>{
  const entered=$('#code').value;
  const r=await fetch('/api/admin/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:entered})});
  const d=await r.json();
  if(d.ok){code=d.token;$('#login').hidden=true;$('#dashboard').hidden=false;load()}
  else $('#login-msg').textContent='Code incorrect.';
};
$('#refresh').onclick=load;
$('#orders').onclick=async e=>{
  if(e.target.dataset.save){
    const id=e.target.dataset.save;
    const status=document.querySelector('[data-status="'+id+'"]').value;
    await fetch('/api/admin/orders/'+id,{method:'PATCH',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({status})});
    load();
  }
  if(e.target.dataset.delete&&confirm('Supprimer cette commande ?')){
    await fetch('/api/admin/orders/'+e.target.dataset.delete,{method:'DELETE',headers:authHeaders()});
    load();
  }
};
