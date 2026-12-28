// Original fictional material for screenshots and local demos. No real research data.
export const figureSVG=`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="760" viewBox="0 0 1080 760">
<rect width="1080" height="760" fill="white"/>
<g font-family="Arial,sans-serif" fill="#333344"><text x="48" y="48" font-size="16" fill="#8b7ba8" letter-spacing="2">DEMONSTRATION DATA · NOT A RESEARCH RESULT</text>
<text x="48" y="98" font-size="29" font-weight="600">A source-linked evidence workflow</text><text x="48" y="128" font-size="16" fill="#7c7589">From experimental design to an interpretable result</text>
<text x="48" y="183" font-size="24" font-weight="600">a</text><g stroke="#dbd4e8" fill="#f8f6fc"><rect x="86" y="158" width="260" height="112" rx="14"/><rect x="410" y="158" width="260" height="112" rx="14"/><rect x="734" y="158" width="260" height="112" rx="14"/></g>
<g text-anchor="middle"><text x="216" y="195" font-size="14" fill="#8b79ae">01 · DESIGN</text><text x="216" y="228" font-size="21">Matched conditions</text><text x="540" y="195" font-size="14" fill="#8b79ae">02 · MEASURE</text><text x="540" y="228" font-size="21">Repeated observations</text><text x="864" y="195" font-size="14" fill="#8b79ae">03 · INTERPRET</text><text x="864" y="228" font-size="21">Check the evidence</text></g>
<g stroke="#9e8bc8" stroke-width="2" fill="none"><path d="M360 214h35m-8-7 8 7-8 7M684 214h35m-8-7 8 7-8 7"/></g>
<text x="48" y="340" font-size="24" font-weight="600">b</text><text x="106" y="341" font-size="18">Normalized signal (illustrative units)</text>
<g stroke="#eeebf3"><path d="M110 405h570M110 470h570M110 535h570M110 600h570"/></g><g stroke="#aaa2b6" stroke-width="1.5" fill="none"><path d="M110 376v248h590"/></g>
<g font-size="14" fill="#8c829b" text-anchor="end"><text x="96" y="410">1.5</text><text x="96" y="475">1.0</text><text x="96" y="540">0.5</text><text x="96" y="605">0.0</text></g>
<rect x="178" y="470" width="90" height="130" rx="5" fill="#c8b9e4"/><rect x="349" y="423" width="90" height="177" rx="5" fill="#9478cc"/><rect x="520" y="390" width="90" height="210" rx="5" fill="#7150b5"/>
<g stroke="#665478" stroke-width="2"><path d="M223 452v36m-13-36h26m-26 36h26M394 400v46m-13-46h26m-26 46h26M565 365v50m-13-50h26m-26 50h26"/></g>
<g font-size="16" text-anchor="middle"><text x="223" y="650">Control</text><text x="394" y="650">Condition A</text><text x="565" y="650">Condition B</text></g>
<rect x="744" y="377" width="250" height="224" rx="14" fill="#f7f5fb"/><text x="770" y="414" font-size="15" fill="#8b79ae">READING CHECKLIST</text><g font-size="17"><text x="770" y="454">What was compared?</text><text x="770" y="493">What do error bars mean?</text><text x="770" y="532">Which claim is supported?</text><text x="770" y="571">What remains uncertain?</text></g>
<text x="48" y="721" font-size="14" fill="#918899">Figure 1 · Original demo artwork. Values and error bars are fictional.</text></g></svg>`;

const para=(id,page,original,translation,type='paragraph')=>({id,page,type,original,translation,status:'complete',bbox:[48,120,540,220]});
export function makeState(){
  const paper={libraryID:1,itemKey:'DEMO0001',attachmentKey:'DEMO0002',title:'From measurements to mechanisms: an evidence-guided reading workflow',authors:['Demo Research Team'],firstAuthor:'Demo Research Team',year:'2026',journal:'演示文献 · 示例数据',doi:''};
  const blocks=[
    para('S001',1,paper.title,'从测量到机制：以证据为线索的文献阅读流程','heading'),
    para('S002',1,'DEMONSTRATION ARTICLE · All observations and numerical values below are fictional.','演示文献：本文的观察、数值与问答均为虚构示例，用于展示插件界面。','note'),
    para('S003',1,'Scientific figures connect experimental design with the claims made in a paper. Reading a figure begins with identifying the comparison, the measured variable, and the evidence needed to support an interpretation. A larger signal alone does not establish a biological mechanism.','科研图表将实验设计与论文中的论断联系起来。读图应先明确比较对象、测量指标，以及支持某种解释所需的证据。信号更大，本身并不能证明某种生物学机制。'),
    para('S004',1,'Results','结果','heading'),
    para('S005',1,'A structured route from observation to interpretation','从观察走向解释的结构化路径','heading'),
    para('S006',1,'The illustrative workflow separates three steps: defining matched conditions, collecting repeated observations, and checking the resulting evidence. Each step answers a different question. Experimental design establishes a comparison; measurement estimates an observable quantity; interpretation asks which conclusions follow from those measurements.','本例将流程分为三个环节：定义可比条件、收集重复观察，以及核对所得证据。每一步回答的问题不同：实验设计建立比较，测量估计可观察的量，解释则判断这些测量能够支持哪些结论。'),
    {id:'F001',page:1,type:'figure',original:'',translation:'',status:'complete',asset:'figure.png',bbox:[48,240,540,586],captionIds:['C001'],readingNote:{status:'complete',mode:'image',recordId:'demo-figure-note',text:'### 图 1 阅读提示\n\n**研究问题**：如何把实验流程、测量结果与论文结论联系起来？本图为演示图，所有数值均为虚构示例。\n\n**先读 a：实验逻辑。** 从左向右依次检查条件是否可比、观察是否重复，以及解释是否受到证据约束。流程箭头说明先后关系，不表示已经证明因果机制。\n\n**再读 b：比较与不确定性。** 横轴为对照、条件 A 和条件 B，纵轴为归一化信号。先确认基准，再比较柱高，最后询问误差线的定义、重复次数和统计检验。仅凭柱高无法判断统计显著性。\n\n**可以支持什么？** 示例展示了如何组织读图问题，帮助区分观察、解释和待验证的推论。[S006 p.1]\n\n**不能据此得出什么？** 这些虚构数据不能支持真实的生物学结论。即使是真实数据，更高信号也不等于机制已经明确或方法具有普遍优势。[S009 p.2]'}},
    para('C001',1,'Figure 1. A fictional evidence workflow. (a) Three stages connect experimental design, repeated measurements, and interpretation. (b) Example normalized signals with illustrative error bars. The numerical values do not represent an experiment.','图 1 虚构的证据阅读流程。(a) 三个阶段连接实验设计、重复测量与解释。(b) 展示归一化信号及示例误差线，数值不代表真实实验。','caption'),
    para('S007',2,'Methods','方法','heading'),
    para('S008',2,'For each comparison, record what was held constant and what was changed. Before interpreting the bars, locate the sample definition, replicate structure, normalization rule, and meaning of the error bars. Source-linked notes make these decisions easier to revisit.','对每项比较，记录保持不变的条件与发生变化的因素。在解释柱形前，找到样本定义、重复结构、归一化规则，以及误差线的含义。带有来源链接的笔记可以帮助我们重新核查这些判断。'),
    para('S009',2,'Discussion and limitations','讨论与局限','heading'),
    para('S010',2,'A transparent reading workflow preserves the difference between a reported observation and a proposed explanation. Important uncertainties should remain visible in the reading notes. Linking an interpretation back to its paragraph or figure supports later verification and discussion.','透明的阅读流程应保留“报告的观察”与“提出的解释”之间的区别。重要的不确定性也应在阅读笔记中保留。将解释链接回对应段落或图表，便于之后核实与讨论。'),
    para('S011',2,'Practical reading checklist','实用阅读清单','heading'),
    para('S012',2,'Ask four questions: What is the research question? How does the method address it? Which result supports the main claim? What alternative explanations remain? Keep your own synthesis separate from the generated discussion, while preserving both in the same paper note.','可以依次追问四件事：研究问题是什么？方法如何回答它？哪项结果支持主要论断？还存在哪些其他解释？个人整理与生成讨论分开保留，同时归入同一篇文献笔记。')
  ];
  blocks.forEach((b,i)=>b.order=i+1);
  const highlights=[
    {category:'研究目标',blockId:'S003',original:'Reading a figure begins with identifying the comparison, the measured variable, and the evidence needed to support an interpretation.',translation:'读图应先明确比较对象、测量指标，以及支持某种解释所需的证据。',explanation:'先把“看到了什么”与“据此可以解释什么”分开。可从问题、方法、结果三个层面组织阅读。'},
    {category:'研究方法',blockId:'S006',original:'The illustrative workflow separates three steps: defining matched conditions, collecting repeated observations, and checking the resulting evidence.',translation:'本例将流程分为三个环节：定义可比条件、收集重复观察，以及核对所得证据。',explanation:'逐步对应图 1a 的三个节点，再检查正文中提供了什么依据。'},
    {category:'主要结果',blockId:'S008',original:'Source-linked notes make these decisions easier to revisit.',translation:'带有来源链接的笔记可以帮助我们重新核查这些判断。',explanation:'保留原文定位，之后修改理解时就能迅速回到证据。'},
    {category:'局限与不足',blockId:'S010',original:'Important uncertainties should remain visible in the reading notes.',translation:'重要的不确定性也应在阅读笔记中保留。',explanation:'示例图不包含真实实验，也不能代替统计检验或机制验证。'}
  ];
  const guide={overview:'### 先建立问题地图\n\n这篇演示文献练习的是“问题—方法—证据—局限”的阅读路径。先用摘要建立问题，再按图 1a 核对方法步骤，最后读图 1b 与讨论段落。\n\n### 阅读时的三个动作\n\n- 圈出论文真正测量的指标，避免把推测当作观察。\n- 每项解释至少连接一处原文或图表来源。\n- 把自己的研究想法写入个人整理区，保留原始讨论供核查。\n\n### 读完以后\n\n尝试用三句话说明：作者问了什么、证据支持什么、哪些仍不确定。演示中的数值为虚构，不能用于科研推论。',readingOrder:['先读摘要与研究目标，再看图 1a 的流程。','对照图 1b 与方法，检查指标与误差线定义。','阅读讨论，记录证据边界和自己的疑问。'],highlights,glossary:[{term:'source-linked notes',translation:'有来源的笔记',note:'保存原文定位，便于复核。'},{term:'replicate',translation:'重复',note:'需区分技术重复与生物学重复。'},{term:'normalization',translation:'归一化',note:'解释数值前核对基准与规则。'}]};
  const reading={id:'DEMO0002:'+('0'.repeat(64)),attachmentKey:'DEMO0002',fingerprint:'0'.repeat(64),revision:1,title:paper.title,status:'complete',doneBlocks:blocks.length,totalBlocks:blocks.length,blocks,assets:[{name:'figure.png',mediaType:'image/png'}],assetPaths:{'figure.png':'assets/figure.svg'},guide,updatedAt:1792886400000,notes:['演示文献 / 示例数据；未调用模型。'],error:''};
  const chat=[{source:'dsh',id:'demo-discussion-1',question:'这篇文献应该从哪里开始读？',answer:'先抓住三个问题：**比较了什么、测量了什么、证据支持什么**。\n\n建议先读研究目标，再看图 1a 的三个流程节点，接着核对图 1b 中的比较与误差线，最后回到讨论检验解释的边界。[S003 p.1]\n\n这是一份演示文献，图中数值为虚构示例。',status:'complete',createdAt:1792886400000,updatedAt:1792886400000},
    {source:'dsh',id:'demo-discussion-2',question:'[F001 p.1] 图里的柱形更高，就能说明方法更好吗？',answer:'**不能仅凭柱高判断。**\n\n先问“更好”指什么：更高的信号、更稳定的结果，还是更可靠的机制证据？这些是不同的问题。\n\n- **确认比较基准**：条件是否可比，信号如何归一化。\n- **理解误差线**：需知道它表示标准差、标准误还是置信区间。\n- **核对证据边界**：柱高不能单独证明统计显著性或因果机制。[S008 p.2]\n\n本图使用虚构数据，只演示读图思路，不支持真实的实验结论。',selection:{kind:'figure',blockId:'F001',page:1,figureNote:false},status:'complete',createdAt:1792886460000,updatedAt:1792886460000}];
  const quote='A larger signal alone does not establish a biological mechanism.';
  const annotations=[{key:'DEMOHL01',color:'#a28ae5',segments:[{blockId:'S003',page:1,language:'original',start:blocks[2].original.indexOf(quote),end:blocks[2].original.indexOf(quote)+quote.length,text:quote}],paragraphRefs:[],editable:true,displayComment:'先核对实验设计，再讨论机制。'}];
  return {key:'demo-paper',paper,reading,layout:{status:'ready',revision:'demo',fonts:[],blocks:{},pages:{'1':{width:594,height:783,rotation:0},'2':{width:594,height:783,rotation:0}}},assets:{'figure.png':'data:image/svg+xml;base64,'+Buffer.from(figureSVG).toString('base64')},fonts:{},annotations,canUndo:false,appearance:{fontSize:20,fontFamily:'serif',chineseFont:'sans',fitWidth:true,showHighlights:true,theme:'light'},chat,busyChat:false,busyReading:false,connected:true,mode:'bilingual',sidebarCollapsed:false,annotationStatus:''};
}

// The mock PDF extractor missed two headings and joined the subtitle to its
// first paragraph. Only the viewer gets this fixture. The sample note and all
// source strings, annotation offsets and block IDs stay unchanged.
export function makeReaderState(){
  const state=makeState(), {reading}=state;
  const roles=[['S004','heading'],['S005','heading']];
  const breaks=[['S005','S006']];
  for(const [id] of roles)reading.blocks.find(b=>b.id===id).type='paragraph';
  reading.flow={version:2,paragraphs:breaks,folded:[{key:'notes-1',ids:['S002']}]};
  const plan={version:1,readingId:reading.id,roles,breaks,moves:[],joins:[],captions:[]};
  return {...state,autoReflow:true,reflowAvailable:true,busyReflow:false,
    reflow:{status:'complete',enabled:true,hasPlan:true,revision:1,changes:roles.length+breaks.length,plan}};
}
