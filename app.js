// Configure config.js with your Supabase project URL and anon key.
const CFG = window.TEST_CONFIG || { supabaseUrl: 'PASTE_SUPABASE_PROJECT_URL', supabaseAnonKey: 'PASTE_SUPABASE_ANON_KEY' };
const configured = CFG.supabaseUrl.startsWith('https://') && CFG.supabaseAnonKey.startsWith('ey');
const db = configured ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseAnonKey) : null;
const $ = id => document.getElementById(id);
const show = id => $(id).classList.remove('hidden'); const hide = id => $(id).classList.add('hidden');
let questions=[], candidate=null, deadline=0, tick=null, recordings={}, recorders={}, streams={};
function configCheck(){if(!db){$('setupMsg').textContent='Admin setup required: add your Supabase URL and anon key in config.js. See README.';$('startBtn').disabled=true;}}
async function loadQuestions(){const {data,error}=await db.from('questions').select('*').eq('active',true).order('position');if(error)throw error;return data||[]}
$('startBtn').onclick=async()=>{const name=$('candidateName').value.trim(),code=$('inviteCode').value.trim();if(!name||!code){$('setupMsg').textContent='Please enter both your name and invitation code.';return}try{questions=await loadQuestions();if(!questions.length)throw new Error('No test questions have been published yet.');candidate={name,code};deadline=Date.now()+30*60*1000;$('welcome').textContent='Welcome, '+name;renderQuestions();hide('setup');show('test');startTimer()}catch(e){$('setupMsg').textContent=e.message||'Could not load test. Please try again.'}};
function renderQuestions(){
 const root=$('questions');root.innerHTML='';
 questions.forEach((q,i)=>{
  const el=document.createElement('article');el.className='question';
  const label=q.max_marks?` · ${q.max_marks} MARKS`:'';
  el.innerHTML=`<div class="qnum">QUESTION ${i+1} · ${String(q.type).toUpperCase()}${label}</div><h3>${esc(q.question)}</h3>`;
  if(q.type==='mcq'||q.type==='tf'||q.type==='multi'){
   (q.options||[]).forEach((op,j)=>{
    const l=document.createElement('label');l.className='choice';
    const inputType=q.type==='multi'?'checkbox':'radio';
    l.innerHTML=`<input type="${inputType}" name="q_${q.id}" value="${j}"><span>${String.fromCharCode(65+j)}. ${esc(op)}</span>`;
    el.append(l);
   });
   if(q.type==='multi'){const note=document.createElement('p');note.className='muted small';note.textContent='Select all options you think are correct.';el.append(note)}
  } else {
   const t=document.createElement('textarea');t.name='q_'+q.id;t.placeholder='Type your answer here…';t.rows=5;el.append(t);
   const voice=document.createElement('div');voice.className='voicebox';
   voice.innerHTML=`<p class="muted small">Or record your answer using your microphone. Audio will be submitted with your answer.</p><button type="button" class="secondary startrec">Start recording</button><button type="button" class="secondary stoprec" disabled>Stop recording</button><p class="recording status">No voice recording yet</p><audio class="audio hidden" controls></audio>`;
   el.append(voice);
   const start=voice.querySelector('.startrec'),stop=voice.querySelector('.stoprec'),status=voice.querySelector('.status'),audio=voice.querySelector('audio');
   start.onclick=async()=>{try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true});streams[q.id]=stream;
    const mime=MediaRecorder.isTypeSupported('audio/webm;codecs=opus')?'audio/webm;codecs=opus':'audio/webm';
    const recorder=new MediaRecorder(stream,{mimeType:mime});recorders[q.id]=recorder;const chunks=[];
    recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
    recorder.onstop=()=>{const blob=new Blob(chunks,{type:recorder.mimeType||'audio/webm'});recordings[q.id]=blob;audio.src=URL.createObjectURL(blob);audio.classList.remove('hidden');status.textContent='Recording ready';stream.getTracks().forEach(t=>t.stop())};
    recorder.start();status.textContent='● Recording…';start.disabled=true;stop.disabled=false;
   }catch(e){status.textContent='Microphone permission denied or unavailable. Allow microphone access and try again.'}};
   stop.onclick=()=>{const r=recorders[q.id];if(r&&r.state==='recording')r.stop();start.disabled=false;stop.disabled=true};
  }
  root.append(el);
 });
}
function startTimer(){const update=()=>{const left=Math.max(0,deadline-Date.now()),m=Math.floor(left/60000),s=Math.floor(left%60000/1000);$('timer').textContent=String(m).padStart(2,'0')+':'+String(s).padStart(2,'0');$('progressBar').style.width=(100*(1-left/1800000))+'%';if(left<=0){clearInterval(tick);submitTest(true)}};update();tick=setInterval(update,250)}
$('answerForm').onsubmit=e=>{e.preventDefault();submitTest(false)};
async function submitTest(auto){
 if(!candidate)return;
 const btn=document.querySelector('.submit');btn.disabled=true;clearInterval(tick);
 try{
  // Stop any active voice recordings before uploading.
  for(const r of Object.values(recorders)){if(r.state==='recording')r.stop()}
  await new Promise(resolve=>setTimeout(resolve,500));
  const submissionId=crypto.randomUUID();
  const {error}=await db.from('submissions').insert({id:submissionId,candidate_name:candidate.name,invitation_code:candidate.code,submitted_at:new Date().toISOString(),auto_submitted:auto});
  if(error)throw error;
  for(const q of questions){
   let answer='';
   if(q.type==='mcq'||q.type==='tf')answer=document.querySelector(`input[name="q_${q.id}"]:checked`)?.value??'';
   else if(q.type==='multi')answer=Array.from(document.querySelectorAll(`input[name="q_${q.id}"]:checked`)).map(x=>x.value).join(',');
   else answer=document.querySelector(`[name="q_${q.id}"]`)?.value??'';
   let audioPath=null;
   if(recordings[q.id]){
    const path=`${submissionId}/${q.id}-${Date.now()}.webm`;
    const {error:upErr}=await db.storage.from('test-audio').upload(path,recordings[q.id],{contentType:recordings[q.id].type||'audio/webm'});
    if(upErr)throw upErr;audioPath=path;
   }
   const {error:ansErr}=await db.from('answers').insert({submission_id:submissionId,question_id:q.id,answer_text:answer,audio_path:audioPath});
   if(ansErr)throw ansErr;
  }
  candidate=null;hide('test');show('done');$('doneMsg').textContent=auto?'Time ended. Your test was automatically submitted.':'Your test was submitted successfully.';
 }catch(e){btn.disabled=false;alert('Submission failed: '+(e.message||'Please contact the admin. Your test has not been confirmed.'))}
}
$('loginBtn').onclick=async()=>{if(!db)return;const {error}=await db.auth.signInWithPassword({email:$('adminEmail').value,password:$('adminPassword').value});if(error){$('loginMsg').textContent=error.message;return}hide('adminLogin');show('admin');loadSubmissions()};
$('logoutBtn').onclick=async()=>{await db.auth.signOut();hide('admin');show('adminLogin')};
async function loadSubmissions(){
 const {data,error}=await db.from('submissions').select('*, answers(*, questions(question, type, options, max_marks, position))').order('submitted_at',{ascending:false});
 if(error){$('submissions').textContent=error.message;return}
 const root=$('submissions');root.innerHTML='';
 (data||[]).forEach(s=>{
  const card=document.createElement('article');card.className='submission';
  card.innerHTML=`<h3>${esc(s.candidate_name)} <span class="muted">· ${esc(s.invitation_code)}</span></h3><p class="muted small">${new Date(s.submitted_at).toLocaleString()} · ${s.auto_submitted?'Auto-submitted':'Submitted'}</p>`;
  (s.answers||[]).sort((a,b)=>(a.questions?.position||0)-(b.questions?.position||0)).forEach((a,i)=>{
   const d=document.createElement('div');d.className='answer';
   d.innerHTML=`<strong>Q${i+1}. ${esc(a.questions?.question||'Question')} (${a.questions?.max_marks??''} marks)</strong><p>${esc(formatAnswer(a.answer_text,a.questions))||'No typed answer'}</p>`;
   if(a.audio_path){const audio=document.createElement('audio');audio.controls=true;audio.className='audio';db.storage.from('test-audio').createSignedUrl(a.audio_path,3600).then(({data})=>{if(data?.signedUrl)audio.src=data.signedUrl});d.append(audio)}
   card.append(d)
  });
  const marks=document.createElement('div');marks.className='markrow';
  marks.innerHTML=`<label>Total marks (out of 100)<input type="number" min="0" max="100" step="1" value="${s.marks??''}" class="marks"></label><button class="secondary publish">Publish result</button>`;
  marks.querySelector('button').onclick=async()=>{const value=Number(marks.querySelector('input').value);if(!Number.isFinite(value)||value<0||value>100){alert('Enter marks from 0 to 100.');return}const {error}=await db.from('submissions').update({marks:value,result_published:true}).eq('id',s.id);if(error)alert(error.message);else alert('Result published.')};
  card.append(marks);root.append(card)
 })
}
function formatAnswer(value,q){if(q?.type==='multi'&&value)return value.split(',').map(v=>{const i=Number(v);return `${String.fromCharCode(65+i)}. ${q.options?.[i]||''}`}).join(' | ');if((q?.type==='mcq'||q?.type==='tf')&&value!==''){const i=Number(value);return `${String.fromCharCode(65+i)}. ${q.options?.[i]||''}`}return value||''}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
if(location.hash==='#admin'){hide('setup');show('adminLogin')}
configCheck();
