import test from 'node:test';
import assert from 'node:assert/strict';
import '../addon/content/table-regions.js';

// Synthetic PDF. The page itself is upright, only the table is sideways.
function fixture(pages = 1) {
  const blocks = [], layout = {pages:{},blocks:{}};
  for (let page = 1; page <= pages; page++) {
    layout.pages[page] = {width:600,height:800,cropBox:[10,20,610,820],rotation:0};
    const add = (id, type, original, bbox, up = true) => {
      blocks.push({page,id,type,original,bbox});
      const x = 10+bbox[0], y = 820-bbox[3];
      const chars = [...original].map((_,i) => {
        const ax=x+(up ? 0 : i*3), ay=y+(up ? i*3 : 0);
        return {line:0,rect:[ax,ay,ax+3,ay+3]};
      });
      layout.blocks[id] = {mapped:true,chars};
    };
    add('h'+page,'paragraph','Page '+page,[70,20,110,32],false);
    // Scramble source order, with single-character values and a caption
    // appearing after the cells in the extracted continuation pages.
    for (let c = 6; c >= 0; c--) for (let r = 0; r < 7; r++) {
      const x=90+r*60, y=700-c*95;
      add(page+'-'+r+'-'+c,'paragraph',c===3 ? 'Y' : 'row'+r,[x,y-(c===3 ? 4 : 22),x+7,y]);
    }
    add('c'+page,'caption',page===1 ? 'Table 2. Values' : 'Table 2. (Continued)',[65,page===1 ? 60 : 625,74,700]);
    add('f'+page,'note','Journal footer',[70,740,540,750],false);
  }
  return {blocks,layout};
}

test('recover sideways tables and continuation pages in reading order, without page furniture', () => {
  const input=fixture(3), original=structuredClone(input);
  const tables=ZNRTables.detect(input.blocks,input.layout);
  assert.equal(tables.length,3);
  const ids=tables.flatMap(t=>t.ids);
  assert.equal(new Set(ids).size,3*49);
  for (const [index,table] of tables.entries()) {
    assert.equal(table.page,index+1);
    assert.equal(table.captionId,'c'+table.page);
    assert.equal(table.rotation,90);
    assert.deepEqual(table.ids,Array.from({length:49},(_,i)=>[table.page,Math.floor(i/7),i%7].join('-')));
    assert.deepEqual(table.bbox,[85,103,462,705]);
    assert.deepEqual(table.rect,[95,115,472,717]);
  }
  assert.deepEqual(input,original);
});

test('require matching direction, a dense grid, clear boundaries and distinct source IDs', () => {
  const cases = [
    ({layout}) => { layout.pages[1].rotation=90; },
    ({layout}) => { layout.blocks.c1.mapped=false; },
    ({layout}) => { layout.blocks.c1.chars.reverse(); },
    ({layout}) => { layout.blocks.c1=layout.blocks.h1; },
    ({layout}) => { for (const [id,b] of Object.entries(layout.blocks)) if (id.startsWith('1-')) b.chars.reverse(); },
    ({blocks}) => { blocks.find(b=>b.id==='c1').original='Figure 2. Values'; },
    ({blocks}) => { blocks.push({...blocks[1]}); },
    ({blocks}) => { blocks.push({page:1,id:'fig',type:'figure',asset:'f',bbox:[94,120,150,360]}); },
    ({blocks}) => { blocks.push({...blocks[0],id:'text',bbox:[70,200,460,230]}); },
    ({blocks}) => { for (const b of blocks) if (b.id.startsWith('1-')) {
      const shift=Number(b.id.split('-')[1])*5;
      b.bbox[1]+=shift; b.bbox[3]+=shift;
    } },
  ];
  for (const change of cases) {
    const input=fixture();
    change(input);
    assert.deepEqual(ZNRTables.detect(input.blocks,input.layout),[],String(change));
  }
});
