'use strict';

const COURSES = [
  {id:'EDS6011', title:'认知与学习'},
  {id:'EDS6013', title:'研究方法与实验'},
  {id:'PSY6092', title:'脑结构与发展'},
  {id:'PSY6094', title:'全纳教育与教学'}
];
const BY_ID = Object.fromEntries(QUESTIONS.map(q => [q.id, q]));
const DAY = 86400000;
const INTERVALS = [0,1,2,4,7,15];
const STORAGE_KEY = 'four-courses-study.v1';
const app = document.querySelector('#app');
const dialog = document.querySelector('#confirm');
const letters = 'ABCD';
const ORIGINAL_ORDER = [0,1,2,3];
const GROUP_SIZE = 10;
const EXAM_SIZE = 20;
const FULL_EXAM = 'all';
const PASS_RATE = .8;
let state = emptyState();
let view = 'home';
let mapCourse = COURSES[0].id;
let groupCourse = COURSES[0].id;
let examCourse = COURSES[0].id;
let mapFilter = 'all';
let mapSearch = '';
let detailId = null;
let detailOpen = false;
let confirmation = null;

function emptyState() {
  return {version:7, records:{}, first:{}, exposure:{}, exams:{}, session:null, courseSessions:{}, examSessions:{}, examResults:{}, report:null};
}
function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function button(text, action, style = '', attrs = '') {
  return '<button class="'+style+'" data-action="'+action+'" '+attrs+'>'+esc(text)+'</button>';
}
function record(id) { return state.records[id] || {}; }
function weak(q) { return ['miss','repaired'].includes(record(q.id).status); }
function due(q, now = Date.now()) { const r=record(q.id); return !!r.status && r.dueAt <= now; }
function countStars() { return Object.values(state.records).filter(r => r.star).length; }
function courseQuestions(course) { return QUESTIONS.filter(q => q.course === course); }
function courseTitle(id) { return COURSES.find(c => c.id === id)?.title || '四科复习'; }
function courseGroups(course) {
  const qs=courseQuestions(course);
  return Array.from({length:Math.ceil(qs.length/GROUP_SIZE)},(_,index)=>({number:index+1,questions:qs.slice(index*GROUP_SIZE,(index+1)*GROUP_SIZE)}));
}
function examGroups(course) {
  const qs=courseQuestions(course);
  return Array.from({length:Math.ceil(qs.length/EXAM_SIZE)},(_,index)=>({number:index+1,questions:qs.slice(index*EXAM_SIZE,(index+1)*EXAM_SIZE)}));
}
function examSet(course, group) {
  return group===FULL_EXAM?{number:FULL_EXAM,questions:courseQuestions(course)}:examGroups(course).find(g=>g.number===group);
}
function groupLabel(group) { return group===FULL_EXAM?'全科自测':group?'第 '+group+' 组':''; }
function courseSessionKey(course, group) { return course+':'+(group??'legacy'); }
function groupSessionStore(mode) { return mode==='course'?state.courseSessions:state.examSessions; }
function savedGroupSession(mode,course,group) {
  const s=state.session,key=courseSessionKey(course,group);
  return s?.mode===mode&&courseSessionKey(s.course,s.group)===key?s:groupSessionStore(mode)[key];
}
function preserveGroupSession() {
  const s=state.session;
  if(s&&['course','exam'].includes(s.mode))groupSessionStore(s.mode)[courseSessionKey(s.course,s.group)]=s;
}
function resumeGroupSession(mode,course,group) {
  const saved=savedGroupSession(mode,course,group);
  if(!saved)return;
  const resume=()=>{
    preserveGroupSession();
    state.session=saved;
    delete groupSessionStore(mode)[courseSessionKey(course,group)];
    save();show('session');
  };
  if(state.session&&!['course','exam'].includes(state.session.mode))confirmAction('切换到这组？','当前未完成的错题或到期复习会被替换，已记录的学习情况会保留。',resume);
  else resume();
}
function sessionRail(s,text) {
  if(!['course','exam'].includes(s.mode))return rail(text);
  return '<div class="rail">'+button(s.mode==='exam'?'返回自测分组':'返回分组',s.mode==='exam'?'exam':'begin','text','data-course="'+s.course+'"')+'<span>'+(s.group?groupLabel(s.group)+' · ':'')+esc(text)+'</span></div>';
}
function groupsScreen() {
  const groups=courseGroups(groupCourse),legacy=savedGroupSession('course',groupCourse,null);
  const previous=legacy?'<section class="sheet group-resume"><div><h2>上次未完成的练习</h2><p class="muted">'+(legacy.phase==='study'?'题卡':'练习')+' · 第 '+(legacy.index+1)+' / '+(legacy.phase==='study'?legacy.studyIds.length:legacy.queue.length)+'</p></div>'+button('继续上次练习','resume-course','', 'data-course="'+groupCourse+'"')+'</section>':'';
  return rail()+'<div class="section-heading"><div><div class="eyebrow">'+groupCourse+' · 选择学习分组</div><h1>'+courseTitle(groupCourse)+'</h1><p class="muted">'+courseQuestions(groupCourse).length+' 道题 · '+groups.length+' 组 · 每组 '+GROUP_SIZE+' 题</p></div></div>'+previous+'<div class="course-grid group-grid">'+groups.map(g=>{
    const qs=g.questions,pending=savedGroupSession('course',groupCourse,g.number);
    const answered=qs.filter(q=>record(q.id).status).length,good=qs.filter(q=>record(q.id).status==='good').length;
    const status=pending?'进行中':good===qs.length?'已掌握':answered===qs.length?'已练完':answered?'已开始':'未开始';
    const position=pending?(pending.phase==='study'?'题卡 · 第 '+(pending.index+1)+' / '+pending.studyIds.length:'练习 · 第 '+(pending.index+1)+' / '+pending.queue.length):'';
    const relearn=answered||pending?button('重新学习','relearn-group','secondary','data-course="'+groupCourse+'" data-group="'+g.number+'"'):'';
    return '<section class="course-card group-card'+(pending?' in-progress':'')+'" data-group="'+g.number+'"><div class="group-title"><h2>第 '+g.number+' 组</h2><span class="group-status">'+status+'</span></div><p class="source">原题 '+esc(qs[0].number)+'–'+esc(qs[qs.length-1].number)+' · '+qs.length+' 题</p><div class="course-meta"><span>已答 '+answered+' / '+qs.length+'</span><span>掌握 '+good+' · 待巩固 '+qs.filter(weak).length+'</span></div><div class="track"><i style="width:'+100*good/qs.length+'%"></i></div>'+(position?'<p class="group-position">'+position+'</p>':'')+'<div class="actions">'+button(pending?'继续本组':answered===qs.length?'直接练习':'开始本组','start-group','','data-course="'+groupCourse+'" data-group="'+g.number+'"')+relearn+'</div></section>';
  }).join('')+'</div>';
}


function fullExamCard(course) {
  const total=courseQuestions(course).length,pending=savedGroupSession('exam',course,FULL_EXAM),result=state.examResults[courseSessionKey(course,FULL_EXAM)];
  return '<section class="sheet group-resume full-exam"><div><h2>全科自测 · '+total+' 题</h2><p class="muted">题目与选项随机排列 · 答对 '+Math.ceil(total*PASS_RATE)+' 题通关</p>'+(pending?'<p class="group-position">已答 '+Object.keys(pending.picks).length+' / '+total+' 题 · 看到第 '+(pending.index+1)+' 题</p>':'')+(result?'<p class="source">上次 '+result.score+' / '+total+' · 最高 '+result.best+' / '+total+'</p>':'')+'</div><div class="actions">'+button(pending?'继续全科自测':result?'再测全科':'开始全科自测','full-exam','','data-course="'+course+'"')+(result?button('查看全科结果','exam-group-report','secondary','data-course="'+course+'" data-group="'+FULL_EXAM+'"'):'')+'</div></section>';
}
function examGroupsScreen() {
  const groups=examGroups(examCourse),legacy=savedGroupSession('exam',examCourse,null);
  const previous=legacy?'<section class="sheet group-resume"><div><h2>上次未完成的自测</h2><p class="muted">已答 '+Object.keys(legacy.picks).length+' / '+legacy.ids.length+' 题</p></div>'+button('继续上次自测','resume-exam','','data-course="'+examCourse+'"')+'</section>':'';
  return rail()+'<div class="section-heading"><div><div class="eyebrow">'+examCourse+' · 选择自测分组</div><h1>'+courseTitle(examCourse)+'</h1><p class="muted">'+courseQuestions(examCourse).length+' 道题 · '+groups.length+' 组 · 每组最多 '+EXAM_SIZE+' 题</p></div></div>'+fullExamCard(examCourse)+previous+'<div class="course-grid group-grid">'+groups.map(g=>{
    const qs=g.questions,total=qs.length,pending=savedGroupSession('exam',examCourse,g.number);
    const result=state.examResults[courseSessionKey(examCourse,g.number)];
    const status=pending?'进行中':result?(result.best/total>=PASS_RATE?'已通关':'待巩固'):'未自测';
    const answered=pending?Object.keys(pending.picks).length:0;
    return '<section class="course-card group-card exam-group-card'+(pending?' in-progress':'')+'" data-group="'+g.number+'"><div class="group-title"><h2>第 '+g.number+' 组</h2><span class="group-status">'+status+'</span></div><p class="source">原题 '+esc(qs[0].number)+'–'+esc(qs[total-1].number)+' · '+total+' 题</p><p class="source">答对 '+Math.ceil(total*PASS_RATE)+' 题通关</p>'+(result?'<div class="course-meta"><span>上次 '+result.score+' / '+total+'</span><span>最高 '+result.best+' / '+total+'</span></div>':'<p class="muted">尚无成绩</p>')+(pending?'<p class="group-position">已答 '+answered+' / '+total+' 题 · 看到第 '+(pending.index+1)+' 题</p>':'')+'<div class="actions">'+button(pending?'继续本组':result?'再测本组':'开始自测','start-exam-group','','data-course="'+examCourse+'" data-group="'+g.number+'"')+(result?button('查看结果','exam-group-report','secondary','data-course="'+examCourse+'" data-group="'+g.number+'"'):'')+'</div></section>';
  }).join('')+'</div>';
}

function save() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { document.querySelector('#storage-warning').hidden = false; }
}
function announce(message) { document.querySelector('#notice').textContent = message; }
function show(nextView) {
  view=nextView;
  const s=state.session;
  if(view==='session'&&s&&(s.phase==='study'||s.response.revealed)){
    const id=s.phase==='study'?s.studyIds[s.index]:s.queue[s.index].id;
    state.exposure[id]=Date.now();
    save();
  }
  render();
  window.scrollTo(0,0);
  app.focus({preventScroll:true});
}
function rail(text = '') {
  return '<div class="rail">'+button('返回课程','home','text')+'<span>'+esc(text || '★ '+countStars()+' 颗攻克星')+'</span></div>';
}
function metrics(qs) {
  const good=qs.filter(q => record(q.id).status === 'good').length;
  const items=[[good,'已掌握'],[qs.filter(weak).length,'待巩固'],[qs.filter(q => due(q)).length,'到期复习'],[countStars(),'攻克星']];
  return '<div class="metrics">'+items.map(([n,label]) => '<div class="metric"><strong>'+n+'</strong><span>'+label+'</span></div>').join('')+'</div>';
}
function home() {
  const s=state.session;
  const title=s ? (s.mode === 'exam' ? '继续这次自测' : s.phase === 'study' ? '接着看题卡' : '接着上次练习') : '每次十题，稳稳记住。';
  const desc=s ? (s.course ? s.course+' · '+(s.group?groupLabel(s.group)+' · ':'') : '')+(s.phase === 'study' ? '第 '+(s.index+1)+' / '+s.studyIds.length+' 张题卡' : '第 '+(s.index+1)+' / '+s.queue.length+' 题') : '四门课程，250 道选择题。先学一轮，再把答案独立选出来。';
  return '<section class="hero"><div><div class="eyebrow">期末复习 · 选择题</div><h1>'+title+'</h1><p>'+desc+'</p><div class="actions">'+button(s?'继续学习':'从 EDS6011 开始',s?'resume':'begin','','data-course="EDS6011"')+button('复习到期题','due')+(state.report?.mode==='exam'?button('查看自测结果','exam-report','secondary'):'')+'</div></div><img class="sheep" src="assets/shaun.webp" alt="小羊肖恩为你加油"></section>'+metrics(QUESTIONS)+'<div class="section-heading"><h2>按课程学习</h2><span>每组 10 题 · 自选进度</span></div><div class="course-grid">'+COURSES.map(c => {
    const qs=courseQuestions(c.id), good=qs.filter(q => record(q.id).status==='good').length, fresh=qs.filter(q => !record(q.id).status).length;
    const history=state.exams[c.id];
    return '<section class="course-card"><span class="code">'+c.id+'</span><h3>'+c.title+'</h3><div class="course-meta"><span>掌握 '+good+' / '+qs.length+'</span><span>待巩固 '+qs.filter(weak).length+' · 未练 '+fresh+'</span></div><div class="track"><i style="width:'+100*good/qs.length+'%"></i></div><div class="actions">'+button('选择分组','begin','','data-course="'+c.id+'"')+button('20 题自测','exam','secondary','data-course="'+c.id+'"')+button(savedGroupSession('exam',c.id,FULL_EXAM)?'继续全科自测':'全科自测','full-exam','secondary','data-course="'+c.id+'"')+button('题目地图','course-map','text','data-course="'+c.id+'"')+'</div>'+(history?'<p class="source">上次自测 '+(history.group?groupLabel(history.group)+' · ':'')+history.score+' / '+history.total+(history.group?'':' · 最高 '+history.best+' / '+history.total)+'</p>':'')+'</section>';
  }).join('')+'</div>';
}
function answerContent(q) {
  return '<div class="explanations">'+q.explanations.map((ex,i) => '<section class="explanation"><h3>'+letters[i]+'. '+esc(q.options[i])+'<small>'+esc(ex.label)+'</small></h3><p>'+esc(ex.text)+'</p></section>').join('')+'</div>'+source(q);
}
function originalExplanation(q) {
  return '<section aria-label="PDF 原题解析"><h3 class="source">原题解析 · PDF 答案 '+letters[q.answer]+'</h3>'+
    '<p>'+esc(q.reason)+'</p>'+answerContent(q)+'</section>';
}
function source(q) {
  return '<details class="source"><summary>复习 PDF 第 '+q.page+' 页 · '+q.course+' 原题 '+q.number+'</summary>'+(q.source?'<p>课件出处　'+esc(q.source)+'</p>':'')+'</details>';
}
function progress(n, index) {
  return '<div class="progress" aria-label="第 '+(index+1)+' / '+n+' 题">'+Array.from({length:n},(_,i) => '<i class="'+(i<=index?'on':'')+'"></i>').join('')+'</div>';
}
function shuffledOptionText(text) {
  return text==='以上都是'||text==='以上皆是'?'其余三项均正确':text;
}
function options(q, pick, revealed, action = 'pick', order = null) {
  const indices=order || ORIGINAL_ORDER;
  return '<div class="options" role="group" aria-label="选择一个答案">'+indices.map((i,position) => {
    const text=order?shuffledOptionText(q.options[i]):q.options[i];
    const cls='option'+(pick===i?' selected':'')+(revealed&&i===q.answer?' correct':'')+(revealed&&pick===i&&i!==q.answer?' wrong':'');
    const mark=revealed?(i===q.answer?'推荐答案':pick===i?'你的选择':''):'';
    return '<button class="'+cls+'" data-action="'+action+'" data-index="'+i+'" aria-pressed="'+(pick===i)+'" '+(revealed||action==='none'?'disabled':'')+'><b>'+letters[position]+'</b><span class="option-text">'+esc(text)+'</span>'+(mark?'<span class="mark">'+mark+'</span>':'')+'</button>';
  }).join('')+'</div>';
}
function sessionScreen() {
  const s=state.session;
  if (!s) return home();
  const q=BY_ID[s.phase==='study'?s.studyIds[s.index]:s.queue[s.index].id];
  if (s.phase==='study') {
    return '<div class="viewer">'+sessionRail(s,'先学再练 · '+(s.index+1)+' / '+s.studyIds.length)+progress(s.studyIds.length,s.index)+'<section class="sheet"><div class="eyebrow">'+q.course+' · 原题 '+q.number+'</div><h1>'+esc(q.q)+'</h1>'+options(q,null,true)+'<div class="study-answer"><strong>'+letters[q.answer]+'</strong>　'+esc(q.options[q.answer])+'</div><p class="muted" style="margin-top:18px">'+esc(q.reason)+'</p><details><summary>展开四项解析</summary>'+answerContent(q)+'</details><div class="actions">'+(s.index?button('上一张','study-prev','secondary'):'')+button(s.index===s.studyIds.length-1?'合上题卡，开始闯关':'下一张','study-next')+'</div></section></div>';
  }
  const step=s.queue[s.index];
  if (s.mode==='exam') {
    const pick=s.picks[q.id] ?? null;
    const answered=Object.keys(s.picks).length;
    return '<div class="viewer">'+sessionRail(s,s.ids.length+' 题自测 · 已答 '+answered+' / '+s.ids.length)+'<section class="sheet"><div class="eyebrow">'+q.course+' · 第 '+(s.index+1)+' 题 · 原题 '+q.number+'</div><h1>'+esc(q.q)+'</h1>'+options(q,pick,false,'pick',s.orders[q.id])+'<div class="actions">'+(s.index?button('上一题','exam-prev','secondary'):'')+(s.index<s.ids.length-1?button('下一题','exam-next'):'')+button('交卷评分','exam-finish','secondary',answered===s.ids.length?'':'disabled')+'</div><div class="exam-nav">'+s.ids.map((id,i) => button(String(i+1),'exam-go',(Object.hasOwn(s.picks,id)?'answered ':'')+(i===s.index?'here':''),'data-index="'+i+'" aria-label="第 '+(i+1)+' 题"')).join('')+'</div><p class="source">答对 '+Math.ceil(s.ids.length*PASS_RATE)+' 题点亮本次通关。</p></section></div>';
  }
  const r=s.response;
  const initialIndex=s.queue.slice(0,s.index+1).filter(x => !x.retry).length;
  const good=r.pick===q.answer;
  const message=r.star?'★ 新点亮一颗攻克星':record(q.id).status==='repaired'?'已补练 · 仍在错题本':good?'已记录 · 答对了':'已加入错题本';
  return '<div class="viewer">'+sessionRail(s,step.retry?'错题补练':'第 '+initialIndex+' / '+s.ids.length+' 题')+progress(s.ids.length,initialIndex-1)+'<section class="sheet"><div class="eyebrow">'+q.course+' · 原题 '+q.number+'</div><h1>'+esc(q.q)+'</h1>'+options(q,r.pick,r.revealed,'pick',step.order)+(r.revealed?'<div class="feedback '+(good?'':'bad')+'"><h2>'+(good?'答对了':'记住这题的判选依据')+'</h2><p>本题答案 <b>'+letters[step.order.indexOf(q.answer)]+'</b> · '+esc(shuffledOptionText(q.options[q.answer]))+'</p></div>'+originalExplanation(q)+'<div class="actions">'+button(s.index===s.queue.length-1?'查看本轮小结':'下一题','next')+'<span class="status-line" role="status">'+message+'</span></div>':'<div class="actions">'+button('提交答案','submit','',r.pick===null?'disabled':'')+'</div>')+'</section></div>';
}
function listScreen(mode) {
  const qs=QUESTIONS.filter(q => mode==='due'?due(q):weak(q));
  const title=mode==='due'?'到期复习':'错题本';
  return '<div class="viewer">'+rail()+'<section class="sheet"><div class="eyebrow">'+title+'</div><h1>'+qs.length+' 道题'+(mode==='due'?'等你复习':'待巩固')+'</h1>'+(qs.length?'<p class="muted">'+(mode==='due'?'每轮最多 10 题，优先复习最早到期的题。':'首次补练答对后安排复习。到期独立答对可移出，间隔满 12 小时可得攻克星，每题一颗。')+'</p>'+button('开始这一轮','list-start','','data-mode="'+mode+'"')+qs.map(q => '<article class="list-item"><div><small>'+q.course+' · 原题 '+q.number+(record(q.id).status==='repaired'?' · 已补练':'')+'</small><p>'+esc(q.q)+'</p></div>'+button('练这题','single','secondary','data-id="'+q.id+'"')+'</article>').join(''):'<div class="empty"><h2>'+(mode==='due'?'本次到期题已完成':'继续积累，慢慢攻克')+'</h2><p>'+(mode==='due'?'答对的题会按 1、2、4、7、15 天安排复习。':'答错的题会自动收进这里。')+'</p>'+button('回到课程','home')+'</div>')+'</section></div>';
}
function mapScreen() {
  const all=courseQuestions(mapCourse);
  const qs=all.filter(q => (mapFilter==='all'||mapFilter==='weak'&&weak(q)||mapFilter==='good'&&record(q.id).status==='good'||mapFilter==='fresh'&&!record(q.id).status) && (!mapSearch||(q.q+' '+q.number+' '+q.options.join(' ')).toLowerCase().includes(mapSearch.toLowerCase())));
  return rail()+'<div class="section-heading"><h1>题目地图</h1><span>点开题号查看或练习</span></div><div class="tabs">'+COURSES.map(c => button(c.id,'course-map',mapCourse===c.id?'active':'','data-course="'+c.id+'"')).join('')+'</div><section class="sheet"><div class="filters"><label class="sr" for="map-filter">筛选掌握状态</label><select id="map-filter">'+[['all','全部题目'],['fresh','未练过'],['weak','待巩固'],['good','已掌握']].map(([v,t]) => '<option value="'+v+'" '+(mapFilter===v?'selected':'')+'>'+t+'</option>').join('')+'</select><label class="sr" for="search">搜索题目或题号</label><input id="search" type="search" value="'+esc(mapSearch)+'" placeholder="搜索题目或题号"></div><div class="legend"><span><i class="dot"></i>未练</span><span><i class="dot weak"></i>待巩固</span><span><i class="dot good"></i>已掌握</span><span>'+qs.length+' 道题</span></div><div class="question-grid">'+qs.map(q => button(q.number,'detail', 'question-cell '+(weak(q)?'weak':record(q.id).status==='good'?'good':''),'data-id="'+q.id+'" aria-label="原题 '+q.number+' '+esc(q.q)+'"')).join('')+'</div>'+(qs.length?'':'<p class="muted">没有符合条件的题目。</p>')+'</section>';
}
function detailScreen() {
  const q=BY_ID[detailId];
  return '<div class="viewer">'+rail()+button('返回题目地图','map','text')+'<section class="sheet" style="margin-top:18px"><div class="eyebrow">'+q.course+' · 原题 '+q.number+'</div><h1>'+esc(q.q)+'</h1>'+options(q,null,false,'none')+(detailOpen?'<div class="feedback"><h2>推荐答案 '+letters[q.answer]+'</h2><p>'+esc(q.reason)+'</p></div>'+answerContent(q):'<div class="actions">'+button('查看答案与解析','detail-answer','secondary')+'</div>')+'<div class="actions">'+button('练这道题','single','','data-id="'+q.id+'"')+'</div></section></div>';
}
function examReview(a, index=0, expanded=false) {
  const q=BY_ID[a.id];
  const wrong=a.pick!==q.answer;
  const pickedLetter=letters[a.order.indexOf(a.pick)];
  const answerLetter=letters[a.order.indexOf(q.answer)];
  return '<details id="exam-question-'+(index+1)+'" class="review-item'+(wrong?' review-wrong':'')+'" data-question-id="'+esc(q.id)+'" '+(expanded?'open':'')+'><summary><span class="'+(wrong?'flag':'')+'">'+(wrong?'答错':'答对')+'</span> · 第 '+(index+1)+' 题<span class="review-source">'+q.course+' · 原题 '+esc(q.number)+'</span><span class="review-question">'+esc(q.q)+'</span></summary>'+
    '<p class="review-choice'+(wrong?' flag':'')+'">你的选择　'+pickedLetter+' · '+esc(shuffledOptionText(q.options[a.pick]))+'</p>'+
    '<p class="review-answer">本卷答案　'+answerLetter+' · '+esc(shuffledOptionText(q.options[q.answer]))+'</p>'+
    originalExplanation(q)+'</details>';
}
function examBreakdown(answers) {
  const indexed=answers.map((answer,index)=>({answer,index}));
  const wrong=indexed.filter(({answer:a})=>a.pick!==BY_ID[a.id].answer);
  const correct=indexed.filter(({answer:a})=>a.pick===BY_ID[a.id].answer);
  return '<section id="exam-mistakes" class="sheet exam-breakdown" tabindex="-1"><h2>本次错题 · '+wrong.length+' 题</h2>'+
    (wrong.length?wrong.map(({answer,index})=>examReview(answer,index,true)).join(''):'<p class="review-answer">全部答对，本次没有错题。</p>')+'</section>'+
    (correct.length?'<section class="sheet exam-breakdown"><details class="correct-reviews"><summary>查看答对的 '+correct.length+' 题</summary>'+correct.map(({answer,index})=>examReview(answer,index)).join('')+'</details></section>':'');
}
function reportScreen() {
  const r=state.report;
  if (!r) return home();
  const isExam=r.mode==='exam', passed=r.good/r.total>=PASS_RATE;
  const hasNextGroup=Number.isInteger(r.group)&&courseGroups(r.course).some(g=>g.number===r.group+1);
  const nextRound=r.mode==='course'&&r.course?(hasNextGroup?button('学习下一组','next-round'):button('选择分组','begin','','data-course="'+r.course+'"')):'';
  const relearn=r.mode==='course'&&r.group?button('重新学习本组','relearn-group','secondary','data-course="'+r.course+'" data-group="'+r.group+'"'):'';
  const mistakes=isExam?r.answers.flatMap((a,index)=>a.pick!==BY_ID[a.id].answer?[index+1]:[]):[];
  const reviewButton=mistakes.length?button('查看本次错题','exam-review'):'';
  const nextExam=isExam&&r.group===FULL_EXAM?button(savedGroupSession('exam',r.course,FULL_EXAM)?'继续全科自测':'再测全科','full-exam',reviewButton?'secondary':'','data-course="'+r.course+'"'):isExam&&Number.isInteger(r.group)&&examGroups(r.course).some(g=>g.number===r.group+1)?button('测验下一组','next-exam-group',reviewButton?'secondary':''):'';
  const returnButton=isExam&&r.course?button('返回自测分组','exam',reviewButton||nextExam?'secondary':'','data-course="'+r.course+'"'):button('返回课程','home',nextRound||reviewButton?'secondary':'');
  const overview=isExam?'<p class="exam-overview">'+(mistakes.length?'本次答错 '+mistakes.length+' 题':'全部答对，本次没有错题。')+'</p>'+
    (mistakes.length?'<div class="mistake-links" aria-label="本次错题题号">'+mistakes.map(n=>button('第 '+n+' 题','exam-review','secondary','data-index="'+n+'"')).join('')+'</div>':''):'';
  return '<div class="viewer">'+rail()+'<section class="sheet result'+(isExam?' exam-result':'')+'"><img src="assets/celebrate.webp" alt="小羊肖恩为你庆祝"><div class="eyebrow">'+(isExam?(r.group===FULL_EXAM?'全科自测完成':r.group?'第 '+r.group+' 组自测完成':'自测完成'):r.group?'第 '+r.group+' 组完成':'本轮完成')+'</div><h1>'+(isExam?(passed?'这轮通关了':'再练一轮，会更熟练'):'又记住了一些知识')+'</h1><div class="score">'+r.good+' <small>/ '+r.total+'</small></div><p class="muted">'+(isExam?'道题答对':'道题首次作答正确')+'</p>'+overview+'<p class="star">★ 本轮新点亮 '+r.stars+' 颗攻克星</p><div class="actions">'+nextRound+relearn+reviewButton+nextExam+returnButton+button('复习错题','weak','secondary')+'</div></section>'+(isExam?examBreakdown(r.answers):'')+'</div>';
}
function render() {
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('active', b.dataset.action===view));
  const pages={home,groups:groupsScreen,'exam-groups':examGroupsScreen,session:sessionScreen,weak:()=>listScreen('weak'),due:()=>listScreen('due'),map:mapScreen,detail:detailScreen,report:reportScreen};
  app.innerHTML=(pages[view]||home)();
}
function shuffled(items) {
  const a=items.slice();
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
function priority(a,b) {
  const group=q => due(q)?(weak(q)?0:1):!record(q.id).status?2:weak(q)?3:4;
  return group(a)-group(b)||(record(a.id).dueAt||0)-(record(b.id).dueAt||0);
}
function confirmAction(title,copy,callback) {
  confirmation=callback;
  document.querySelector('#dialog-title').textContent=title;
  document.querySelector('#dialog-copy').textContent=copy;
  dialog.showModal();
}
function start(mode, course=null, id=null, group=null, relearn=false) {
  relearn=mode==='course'&&relearn;
  const grouped=mode==='course'||mode==='exam'&&group!==null;
  const selected=grouped?(mode==='course'?courseGroups(course).find(g=>g.number===group):examSet(course,group)):null;
  if(grouped){
    if(!selected)return;
    if(!relearn&&savedGroupSession(mode,course,group)){resumeGroupSession(mode,course,group);return;}
  }
  const launch=()=>{
    let qs=selected?selected.questions:mode==='single'?[BY_ID[id]]:mode==='weak'?QUESTIONS.filter(weak):mode==='due'?QUESTIONS.filter(q=>due(q)):courseQuestions(course);
    if(mode==='exam')qs=shuffled(qs).slice(0,selected?qs.length:EXAM_SIZE);
    else if(mode!=='course')qs=qs.slice().sort(priority).slice(0,GROUP_SIZE);
    if(!qs.length){show(mode==='weak'?'weak':'due');return;}
    preserveGroupSession();
    const ids=qs.map(q=>q.id);
    const studyIds=mode==='course'?ids.filter(id=>relearn||!record(id).status):[];
    const learn=studyIds.length>0;
    state.session={mode,course,phase:learn?'study':'quiz',ids,studyIds,queue:ids.map(id=>({id,retry:false})),index:0,picks:{},initial:{},stars:0,response:{pick:null,revealed:false,star:false}};
    if(relearn)state.session.relearn=true;
    if(grouped){
      state.session.group=group;
      delete groupSessionStore(mode)[courseSessionKey(course,group)];
    }
    if(mode==='exam'){
      state.session.orders=Object.fromEntries(ids.map(id=>[id,shuffled(ORIGINAL_ORDER)]));
    }else{
      for(const step of state.session.queue)step.order=shuffled(ORIGINAL_ORDER);
    }
    if(learn)state.exposure[studyIds[0]]=Date.now();
    save();show('session');
  };
  const replacesReview=state.session&&!['course','exam'].includes(state.session.mode);
  if(relearn&&savedGroupSession(mode,course,group))confirmAction('重新学习第 '+group+' 组？','本组未完成的题卡和作答将从头开始。'+(replacesReview?'当前未完成的复习轮次也会被替换。':'')+'已记录的掌握情况、成绩和攻克星会保留。',launch);
  else if(replacesReview)confirmAction('开始新的练习？','当前这一轮的作答进度会被替换，已记录的掌握情况和攻克星会保留。',launch);
  else launch();
}
function nextRecallAfter(last) {
  const tomorrow=new Date(last);tomorrow.setHours(24,0,0,0);
  return Math.max(tomorrow.getTime(),last+DAY/2);
}
function recordAnswer(id, good, retry=false, now=Date.now()) {
  const old=record(id);
  if(good&&retry&&old.status==='good'){old.last=now;return false;}
  const pending=['miss','repaired'].includes(old.status);
  const early=pending&&now<(old.status==='repaired'?old.dueAt:nextRecallAfter(old.last));
  let status=good?'good':'miss',stage=old.stage||0,dueAt=old.dueAt;
  if(!good){stage=0;dueAt=now;}
  else if(retry||early){
    status='repaired';stage=0;
    if(old.status!=='repaired')dueAt=nextRecallAfter(now);
  }else if(!stage||dueAt==null||now>=dueAt){
    stage=Math.min(stage+1,INTERVALS.length-1);dueAt=now+INTERVALS[stage]*DAY;
  }
  const lastMiss=good?old.lastMiss:now;
  const lastSeen=Math.max(old.last||0,state.exposure[id]||0);
  const star=status==='good'&&!old.star&&Number.isFinite(lastMiss)&&now-lastMiss>=DAY/2&&now-lastSeen>=DAY/2;
  state.records[id]={status,stage,dueAt,last:now,lastMiss,star:!!old.star||star};
  return star;
}
function submit() {
  const s=state.session;
  if(!s||s.phase!=='quiz'||s.mode==='exam'||s.response.revealed||s.response.pick===null)return;
  const step=s.queue[s.index],q=BY_ID[step.id],good=s.response.pick===q.answer;
  s.response.star=recordAnswer(q.id,good,step.retry);
  if(s.response.star)s.stars++;
  state.exposure[q.id]=Date.now();
  s.response.revealed=true;
  if(!step.retry){
    s.initial[q.id]=good;
    if(!good)s.queue.splice(s.index+3,0,{id:q.id,retry:true,order:shuffled(ORIGINAL_ORDER)});
  }
  save();render();
}
function next() {
  const s=state.session;
  if(!s||!s.response.revealed)return;
  if(s.index+1<s.queue.length){
    s.index++;s.response={pick:null,revealed:false,star:false};
    save();show('session');
  }else{
    state.report={mode:s.mode,total:s.ids.length,good:Object.values(s.initial).filter(Boolean).length,stars:s.stars,answers:[]};
    if(s.mode==='course'){
      state.report.course=s.course;
      if(s.group)state.report.group=s.group;
      if(s.relearn)state.report.relearn=true;
    }
    state.session=null;save();show('report');
  }
}
function finishExam() {
  const s=state.session;
  if(!s||s.mode!=='exam'||Object.keys(s.picks).length!==s.ids.length)return;
  const answers=s.ids.map(id=>({id,pick:s.picks[id],order:[...s.orders[id]]}));
  const good=answers.filter(a=>a.pick===BY_ID[a.id].answer).length;
  let stars=0;
  for(const a of answers){
    if(recordAnswer(a.id,a.pick===BY_ID[a.id].answer))stars++;
    state.exposure[a.id]=Date.now();
  }
  const key=courseSessionKey(s.course,s.group);
  const old=s.group?state.examResults[key]:state.exams[s.course]?.group?null:state.exams[s.course];
  const summary={score:good,total:s.ids.length,best:Math.max(good,old?.best||0)};
  state.exams[s.course]={...summary,...(s.group?{group:s.group}:{})};
  state.report={mode:'exam',course:s.course,total:s.ids.length,good,stars,answers,...(s.group?{group:s.group}:{})};
  if(s.group)state.examResults[key]={...summary,report:state.report};
  state.session=null;save();show('report');
}
function validate(raw) {
  const check=ok=>{if(!ok)throw Error('无效的进度文件');};
  const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
  const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
  const time=n=>int(n,0,8640000000000000);
  const id=x=>typeof x==='string'&&Object.hasOwn(BY_ID,x);
  const course=x=>COURSES.some(c=>c.id===x);
  check(object(raw)&&[1,2,3,4,5,6,7].includes(raw.version)&&object(raw.records)&&object(raw.first)&&object(raw.exposure)&&object(raw.exams));
  const readOrder=value=>{
    if(raw.version===1)return [...ORIGINAL_ORDER];
    check(Array.isArray(value)&&value.length===4&&new Set(value).size===4&&value.every(i=>int(i,0,3)));
    return [...value];
  };
  const out=emptyState();
  for(const [key,r] of Object.entries(raw.records)){
    check(id(key)&&object(r)&&['good','miss','repaired'].includes(r.status)&&int(r.stage,0,5)&&time(r.last)&&time(r.dueAt)&&typeof r.star==='boolean'&&(r.lastMiss===undefined||time(r.lastMiss)));
    out.records[key]={status:r.status,stage:r.stage,last:r.last,dueAt:r.dueAt,star:r.star,lastMiss:r.lastMiss};
  }
  for(const [key,v] of Object.entries(raw.first)){check(course(key)&&typeof v==='boolean');out.first[key]=v;}
  for(const [key,v] of Object.entries(raw.exposure)){check(id(key)&&time(v));out.exposure[key]=v;}
  for(const [key,r] of Object.entries(raw.exams)){
    check(course(key)&&object(r));
    const total=r.group===undefined?EXAM_SIZE:examSet(key,r.group)?.questions.length;
    check(total&&r.total===total&&int(r.score,0,total)&&int(r.best,r.score,total));
    out.exams[key]={score:r.score,total,best:r.best,...(r.group!==undefined?{group:r.group}:{})};
  }
  const readSession=s=>{
    check(object(s)&&['course','exam','weak','due','single'].includes(s.mode)&&['study','quiz'].includes(s.phase));
    check(s.course===null||course(s.course));
    if(['course','exam'].includes(s.mode))check(course(s.course));
    check(Array.isArray(s.ids)&&s.ids.length>0&&s.ids.length<=(s.mode==='exam'?courseQuestions(s.course).length:GROUP_SIZE)&&s.ids.every(id)&&new Set(s.ids).size===s.ids.length);
    if(s.mode==='exam')check(s.phase==='quiz'&&s.ids.length===(s.group===undefined?EXAM_SIZE:examSet(s.course,s.group)?.questions.length));
    if(s.course)check(s.ids.every(key=>BY_ID[key].course===s.course));
    check(Array.isArray(s.queue)&&s.queue.length>=s.ids.length&&s.queue.length<=s.ids.length*2&&s.queue.every(x=>object(x)&&s.ids.includes(x.id)&&typeof x.retry==='boolean'));
    check(JSON.stringify(s.queue.filter(x=>!x.retry).map(x=>x.id))===JSON.stringify(s.ids));
    const retryIds=s.queue.filter(x=>x.retry).map(x=>x.id);
    check(new Set(retryIds).size===retryIds.length);
    if(s.mode==='exam')check(retryIds.length===0);
    const studyIds=raw.version<3?(s.phase==='study'?[...s.ids]:[]):s.studyIds;
    check(Array.isArray(studyIds)&&studyIds.every(key=>s.ids.includes(key))&&new Set(studyIds).size===studyIds.length);
    check(JSON.stringify(studyIds)===JSON.stringify(s.ids.filter(key=>studyIds.includes(key))));
    if(s.mode!=='course')check(studyIds.length===0);
    if(s.phase==='study')check(s.mode==='course'&&studyIds.length>0);
    check(int(s.index,0,(s.phase==='study'?studyIds:s.queue).length-1)&&int(s.stars,0,s.ids.length)&&object(s.picks)&&object(s.initial));
    const picks={},initial={};
    for(const [key,v] of Object.entries(s.picks)){check(s.ids.includes(key)&&int(v,0,3));picks[key]=v;}
    for(const [key,v] of Object.entries(s.initial)){check(s.ids.includes(key)&&typeof v==='boolean');initial[key]=v;}
    const r=s.response;
    check(object(r)&&(r.pick===null||int(r.pick,0,3))&&typeof r.revealed==='boolean'&&typeof r.star==='boolean'&&(!r.revealed||r.pick!==null));
    const clean={mode:s.mode,course:s.course,phase:s.phase,ids:[...s.ids],studyIds:[...studyIds],queue:s.queue.map(x=>({id:x.id,retry:x.retry})),index:s.index,stars:s.stars,picks,initial,response:{pick:r.pick,revealed:r.revealed,star:r.star}};
    if(s.mode==='exam'){
      if(raw.version>=2)check(object(s.orders)&&Object.keys(s.orders).length===s.ids.length&&Object.keys(s.orders).every(key=>s.ids.includes(key)));
      clean.orders=Object.fromEntries(s.ids.map(key=>[key,readOrder(s.orders?.[key])]));
    }else{
      clean.queue.forEach((step,i)=>{
        step.order=raw.version<3?[...ORIGINAL_ORDER]:readOrder(s.queue[i].order);
      });
    }
    if(s.mode==='course'){
      const groups=courseGroups(s.course);
      if(s.group!==undefined){
        check(int(s.group,1,groups.length));
        check(JSON.stringify(s.ids)===JSON.stringify(groups[s.group-1].questions.map(q=>q.id)));
        clean.group=s.group;
      }else{
        const matching=groups.find(g=>JSON.stringify(s.ids)===JSON.stringify(g.questions.map(q=>q.id)));
        if(matching)clean.group=matching.number;
      }
    }else if(s.mode==='exam'&&s.group!==undefined){
      const selected=examSet(s.course,s.group);
      check(selected&&selected.questions.length===s.ids.length&&selected.questions.every(q=>s.ids.includes(q.id)));
      clean.group=s.group;
    }else check(s.group===undefined);
    if(s.relearn!==undefined){
      check(s.mode==='course'&&s.relearn===true&&clean.group&&JSON.stringify(studyIds)===JSON.stringify(s.ids));
      clean.relearn=true;
    }
    return clean;
  };
  if(raw.session)out.session=readSession(raw.session);
  if(raw.version>=4){
    check(object(raw.courseSessions)&&Object.keys(raw.courseSessions).length<=COURSES.reduce((n,c)=>n+courseGroups(c.id).length+1,0));
    for(const [key,s] of Object.entries(raw.courseSessions)){
      const pending=readSession(s);
      check(pending.mode==='course'&&key===courseSessionKey(pending.course,pending.group));
      check(out.session?.mode!=='course'||key!==courseSessionKey(out.session.course,out.session.group));
      out.courseSessions[key]=pending;
    }
  }
  if(raw.version>=5){
    check(object(raw.examSessions)&&Object.keys(raw.examSessions).length<=COURSES.reduce((n,c)=>n+examGroups(c.id).length+2,0));
    for(const [key,s] of Object.entries(raw.examSessions)){
      const pending=readSession(s);
      check(pending.mode==='exam'&&key===courseSessionKey(pending.course,pending.group));
      check(out.session?.mode!=='exam'||key!==courseSessionKey(out.session.course,out.session.group));
      out.examSessions[key]=pending;
    }
  }
  const readReport=r=>{
    check(object(r)&&['course','exam','weak','due','single'].includes(r.mode)&&int(r.total,1,r.mode==='exam'?Math.max(EXAM_SIZE,courseQuestions(r.course).length):EXAM_SIZE)&&int(r.good,0,r.total)&&int(r.stars,0,r.total)&&Array.isArray(r.answers));
    check(r.answers.length===(r.mode==='exam'?r.total:0)&&r.answers.every(a=>object(a)&&id(a.id)&&int(a.pick,0,3)));
    const clean={mode:r.mode,total:r.total,good:r.good,stars:r.stars,answers:r.answers.map(a=>({id:a.id,pick:a.pick,order:readOrder(a.order)}))};
    if(r.course!==undefined){
      check(['course','exam'].includes(r.mode)&&course(r.course));
      clean.course=r.course;
    }
    if(r.mode==='exam'){
      clean.course=clean.course||BY_ID[r.answers[0].id].course;
      check(new Set(r.answers.map(a=>a.id)).size===r.total&&r.answers.every(a=>BY_ID[a.id].course===clean.course));
      check(r.good===r.answers.filter(a=>a.pick===BY_ID[a.id].answer).length);
      if(r.group===undefined)check(r.total===EXAM_SIZE);
    }
    if(r.group!==undefined){
      check(['course','exam'].includes(r.mode)&&course(clean.course));
      if(r.mode==='course')check(int(r.group,1,courseGroups(clean.course).length));
      clean.group=r.group;
      if(r.mode==='exam'){
        const selected=examSet(clean.course,r.group);
        check(selected);
        const qs=selected.questions;
        check(r.total===qs.length&&qs.every(q=>r.answers.some(a=>a.id===q.id)));
      }
    }
    if(r.relearn!==undefined){
      check(r.mode==='course'&&r.relearn===true&&clean.group);
      clean.relearn=true;
    }
    return clean;
  };
  if(raw.report)out.report=readReport(raw.report);
  if(raw.version>=5){
    check(object(raw.examResults)&&Object.keys(raw.examResults).length<=COURSES.reduce((n,c)=>n+examGroups(c.id).length+1,0));
    for(const [key,r] of Object.entries(raw.examResults)){
      check(object(r));
      const report=readReport(r.report);
      check(report.mode==='exam'&&report.group&&key===courseSessionKey(report.course,report.group));
      check(r.total===report.total&&r.score===report.good&&int(r.best,r.score,r.total));
      out.examResults[key]={score:r.score,total:r.total,best:r.best,report};
    }
  }
  return out;
}
function download() {
  const blob=new Blob([JSON.stringify({app:'four-courses-study',progress:state},null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='四科复习进度-'+new Date().toISOString().slice(0,10)+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function handle(action, data) {
  if(['home','due','weak','map'].includes(action)){show(action);return;}
  if(action==='exam-report'){if(state.report?.mode==='exam')show('report');return;}
  if(action==='exam-review'){
    const target=document.getElementById(data.index?'exam-question-'+data.index:'exam-mistakes');
    if(target){
      if(target.tagName==='DETAILS')target.open=true;
      target.scrollIntoView({block:'start'});
      (target.querySelector('summary')||target).focus({preventScroll:true});
    }
    return;
  }
  if(action==='resume'){show('session');return;}
  if(action==='begin'){
    if(COURSES.some(c=>c.id===data.course)){groupCourse=data.course;show('groups');}
    return;
  }
  if(action==='start-group'){start('course',data.course,null,Number(data.group));return;}
  if(action==='relearn-group'){start('course',data.course,null,Number(data.group),true);return;}
  if(action==='resume-course'){resumeGroupSession('course',data.course,null);return;}
  if(action==='next-round'){
    const r=state.report;
    if(r?.mode==='course'&&r.course){
      const nextGroup=courseGroups(r.course).find(g=>g.number===r.group+1);
      if(nextGroup){
        const pending=savedGroupSession('course',r.course,nextGroup.number);
        if(r.relearn&&pending?.relearn)resumeGroupSession('course',r.course,nextGroup.number);
        else start('course',r.course,null,nextGroup.number,!!r.relearn);
      }
      else{groupCourse=r.course;show('groups');}
    }
    return;
  }
  if(action==='exam'){
    if(COURSES.some(c=>c.id===data.course)){examCourse=data.course;show('exam-groups');}
    return;
  }
  if(action==='full-exam'){
    if(COURSES.some(c=>c.id===data.course))start('exam',data.course,null,FULL_EXAM);
    return;
  }
  if(action==='start-exam-group'){start('exam',data.course,null,Number(data.group));return;}
  if(action==='resume-exam'){resumeGroupSession('exam',data.course,null);return;}
  if(action==='exam-group-report'){
    const result=state.examResults[courseSessionKey(data.course,data.group===FULL_EXAM?FULL_EXAM:Number(data.group))];
    if(result){state.report=result.report;save();show('report');}
    return;
  }
  if(action==='next-exam-group'){
    const r=state.report;
    if(r?.mode==='exam'&&Number.isInteger(r.group))start('exam',r.course,null,r.group+1);
    return;
  }
  if(action==='list-start'){start(data.mode);return;}
  if(action==='single'){start('single',null,data.id);return;}
  if(action==='course-map'){mapCourse=data.course;mapFilter='all';mapSearch='';show('map');return;}
  if(action==='detail'){detailId=data.id;detailOpen=false;show('detail');return;}
  if(action==='detail-answer'){detailOpen=true;state.exposure[detailId]=Date.now();save();render();return;}
  if(action==='export'){download();return;}
  if(action==='import'){document.querySelector('#backup').click();return;}
  if(action==='reset'){
    confirmAction('重置全部学习进度？','将清除四门课的答题记录、错题、攻克星和未完成练习。',()=>{state=emptyState();save();show('home');announce('学习进度已重置。');});
    return;
  }
  const s=state.session;
  if(!s)return;
  if(s.phase==='study'){
    if(action==='study-prev')s.index=Math.max(0,s.index-1);
    if(action==='study-next'){
      if(s.index===s.studyIds.length-1){s.phase='quiz';s.index=0;state.first[s.course]=true;}
      else s.index++;
    }
    if(s.phase==='study')state.exposure[s.studyIds[s.index]]=Date.now();
    save();show('session');return;
  }
  if(action==='pick'){
    const i=Number(data.index);
    if(!Number.isInteger(i)||i<0||i>3)return;
    if(s.mode==='exam')s.picks[s.queue[s.index].id]=i;
    else if(!s.response.revealed)s.response.pick=i;
    save();render();
    app.querySelector('[data-action="pick"][data-index="'+i+'"]')?.focus();
  }
  if(action==='submit')submit();
  if(action==='next')next();
  if(action==='exam-finish')finishExam();
  if(s.mode==='exam'&&['exam-prev','exam-next','exam-go'].includes(action)){
    const index=action==='exam-go'?Number(data.index):s.index+(action==='exam-next'?1:-1);
    if(Number.isInteger(index)&&index>=0&&index<s.ids.length){s.index=index;save();show('session');}
  }
}
document.addEventListener('click',e=>{
  const target=e.target.closest('button[data-action]');
  if(target&&!target.disabled)handle(target.dataset.action,target.dataset);
});
document.querySelector('#cancel').onclick=()=>dialog.close();
document.querySelector('#accept').onclick=()=>{const action=confirmation;dialog.close();confirmation=null;action?.();};
dialog.addEventListener('close',()=>{confirmation=null;});
document.querySelector('#backup').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  try{
    if(file.size>3000000)throw Error();
    const data=JSON.parse(await file.text());
    if(data.app!=='four-courses-study')throw Error();
    const candidate=validate(data.progress);
    confirmAction('恢复学习进度？','导入 '+Object.keys(candidate.records).length+' 条答题记录，替换当前浏览器的四科学习进度。',()=>{state=candidate;save();show('home');announce('已恢复学习进度。');});
  }catch{announce('导入失败，请选择从四科复习手记导出的 JSON 进度文件。');}
};
app.addEventListener('toggle',e=>{
  const item=e.target;
  if(view==='report'&&item.matches('.review-item[open]')&&Object.hasOwn(BY_ID,item.dataset.questionId)){
    state.exposure[item.dataset.questionId]=Date.now();save();
  }
},true);
app.addEventListener('change',e=>{
  if(e.target.id==='map-filter'){mapFilter=e.target.value;render();}
});
app.addEventListener('input',e=>{
  if(e.target.id==='search'){
    const position=e.target.selectionStart;mapSearch=e.target.value;render();
    const input=document.querySelector('#search');input.focus();input.setSelectionRange(position,position);
  }
});
document.addEventListener('keydown',e=>{
  if(e.defaultPrevented||e.repeat||e.isComposing||e.keyCode===229||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||dialog.open||e.target.closest('input,select,textarea,summary,a,[contenteditable]'))return;
  if(view!=='session')return;
  const key=e.key.toUpperCase();
  let target;
  if(/^[1-4A-D]$/.test(key)){
    const index=/^[1-4]$/.test(key)?Number(key)-1:letters.indexOf(key);
    target=app.querySelectorAll('[data-action="pick"]:not(:disabled)')[index];
  }
  if(key==='ENTER'){
    if(e.target.closest('button')&&!e.target.closest('.option'))return;
    target=app.querySelector('[data-action="submit"]:not(:disabled),[data-action="next"],[data-action="study-next"],[data-action="exam-next"]');
  }
  if(target){e.preventDefault();target.click();}
});
window.addEventListener('storage',e=>{
  if(e.key!==STORAGE_KEY)return;
  try{state=e.newValue?validate(JSON.parse(e.newValue)):emptyState();show('home');announce('已同步另一个标签页的学习进度。');}
  catch{announce('另一个标签页的进度读取失败，请先导出当前备份。');}
});
try{
  const saved=localStorage.getItem(STORAGE_KEY);
  if(saved)state=validate(JSON.parse(saved));
}catch{document.querySelector('#storage-warning').hidden=false;}
render();
