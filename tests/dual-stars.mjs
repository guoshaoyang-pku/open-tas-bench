// node --test tests/dual-stars.mjs — drive the actual template, including deferred metadata.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';

const html = readFileSync(new URL('../site/independent.template.html', import.meta.url), 'utf8');
function mount() {
  const el = () => ({
    dataset:{}, addEventListener(k,f){this['on'+k]=f}, toggleAttribute(k,v){this[k]=v}, getAttribute(k){return this[k]},
    children:[], append(x){this.children.push(x)}, add(x){this.append(x)}, replaceChildren(){this.children=[]},
    setAttribute(){}, removeAttribute(k){delete this[k]}, click(){this.onclick()}, load(){this.readyState=0},
    pause(){this.paused=true}, async play(){this.paused=false},
  });
  const nodes = Object.fromEntries([...html.matchAll(/ id="(\w+)"/g)].map(m=>[m[1],el()]));
  const record = {id:'dual-stars', evidence:{path:'full.json'}, movie:{path:'full.mp4',fps:60}, poster:1,
    frames:[{path:'intro.png'}, {path:'first.png'}, {path:'second.png'}],
    chapters:[{name:'intro',first_tick:0,video_frame:0,video_tick:2,photo:0,photo_tick:110},
              {name:'second',first_tick:692,video_frame:345,video_tick:692,photo:1,photo_tick:899}]};
  const items = [record, {...record,id:'clip',movie:{path:'clip.mp4'},chapters:null}];
  const location = {hash:''}, events = {};
  const script = html.split('<script>')[1].split('</script>')[0];
  runInNewContext(script.replace('/*COLLECTION*/null',JSON.stringify(items)), {
    location, requestAnimationFrame:f=>f(), addEventListener(k,f){events[k]=f}, Option:class {},
    document:{getElementById:id=>nodes[id],createElement:el}
  });
  return {...nodes, switchRecord(){location.hash='#clip';events.hashchange()}};
}

test('chapter seeks use sample PTS and keep native still links separate', () => {
  const {chapter,playLevel,firstPhoto,film,file,watch,mark,right} = mount();
  assert.equal(chapter.selectedIndex,1);
  playLevel.click();
  film.readyState=1; film.onloadedmetadata();
  assert.equal(film.currentTime,345/60);
  assert.ok(film.paused); film.onseeked(); assert.ok(!film.paused);
  assert.equal(film.muted,true);
  assert.equal(file.href,'full.mp4');
  chapter.selectedIndex=0; chapter.onchange();
  assert.equal(film.currentTime,0);
  film.onseeked();
  film.currentTime=345/60; film.ontimeupdate();
  assert.equal(chapter.selectedIndex,1);
  firstPhoto.click();
  assert.equal(file.href,'first.png');
  assert.ok(film.paused && film.hidden);
  assert.match(mark.textContent,/899 tick/);
  right.click(); assert.equal(file.href,'second.png');
  watch.click(); assert.equal(film.currentTime,0);
  watch.click(); assert.equal(file.href,'second.png');
});

test('returning to photos or switching records cancels delayed playback', () => {
  const {playLevel,film,watch,chapters,switchRecord} = mount();
  playLevel.click(); const stale=film.onloadedmetadata;
  watch.click(); stale(); assert.ok(film.paused);
  playLevel.click(); const late=film.onloadedmetadata;
  switchRecord(); late(); assert.ok(chapters.hidden && film.paused);
  watch.click(); film.readyState=1; film.onloadedmetadata();
  assert.equal(film.src,'clip.mp4');
  assert.equal(film.currentTime,0);
});
