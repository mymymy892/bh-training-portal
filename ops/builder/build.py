#!/usr/bin/env python3
"""Benevolent House document builder.
  build.py check  KIND answers.json [--kinship]           list what is missing or wrong
  build.py draft  KIND answers.json OUTDIR NAME [--kinship]   Word and PDF, no signatures (--kinship when child.kinship_home is true)
  build.py check|draft  closing|transfer|discharge ITEM.json [OUTDIR NAME]   the finalized summary, no signatures: put the finalized answers in ITEM.json's item.doc first
  build.py final  KIND item.json    OUTDIR NAME          approved item (the 'get' reply): Word and PDF with the signatures and true dates
72-HOUR PLAN, Ms. Orr's standing rules (Dec 23, 2026): staff will not go through several versions, so the plan must be finished the first time.
  1. No Immediate Goals section or goals wording, and no due dates or deadlines for medical, dental, CANS or service plan items (a booked appointment date is fine).
  2. No hedging, gaps or open questions in the plan. State what is known as fact. If a fact is missing, never invent it and never say in the plan that it is missing: leave it out, and list it under "Needs a person" in your final reply. If a required item then has nothing true to say, do not send the plan.
     Keep an allegation worded as an allegation; never turn it into a fact. A safety concern, diagnosis, medicine or history that a source supports is always stated, calmly and accurately. Never leave one out to make the plan read better.
  3. No sources, methods or preparation wording. The child's first name, never "the child". No contractions.
  4. After the draft is built, do the second pass that build.py prints, fix, rebuild and repeat until every line passes. Only then send it.
EVERY DOCUMENT, Ms. Orr's deep audit (Dec 23, 2026): she is not there to catch things between drafts, so each one must be finished the first time.
  Admission assessments and addenda are refused for hedging, unfinished wording, gaps, sources, methods or tool wording. A summary prints "Look at" lines instead, because staff answers keep their meaning; fix each one unless it is a true fact about the case.
  "Not known" stays a true answer to a yes or no question on the admission assessment: never turn it into Yes or No. Next to it, say what Benevolent House does to keep the child safe in that area, and use item a175 for what was asked for and from whom.
  When a required line on the admission assessment has no answer yet, do not write that it was missing or not received (this replaces any older instruction to say so). Write the true, forward
  sentence instead: "Benevolent House is gathering this information from <the person it was asked of>, and the caregivers watch for and report any concern in this area." Then list it in a175. If nobody has
  been asked, say so under "Needs a person" in your final reply. Never hold back an admission assessment only because of these lines.
  Every document gets the second pass that build.py prints. The finished Word file is refused if it has highlighting, brackets or fill-in marks.
KIND: plan72 admission addendum (answers keyed by id in KIND.json); closing transfer discharge are built from the portal's own summary layout."""
import sys,json,os,re,base64,io,subprocess,datetime,zoneinfo
from docx import Document
from docx.shared import Pt,Inches,RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
H=os.path.dirname(os.path.abspath(__file__));GREEN='2E7D4F';G=RGBColor(0x2e,0x7d,0x4f);GR=RGBColor(0x66,0x66,0x66)
W3=('plan72','admission','addendum')
ROLE={'christopher orr':('Christopher R. Orr, LCPAA','Chief Operating Officer','sig_corr'),'tanya orr':('Tanya Orr, LCPAA','Chief Executive Director','sig_torr'),'haddie mashburn':('Haddie R. Mashburn, LCPAA','Case Manager Supervisor','sig_haddie')}
skel=lambda k:json.load(open(f'{H}/{k}.json',encoding='utf-8'))
def empty(v): return v is None or (isinstance(v,(str,list,dict)) and not v)
def check(k,a,kin=False):
    bad=[]
    if k in W3:
        ids=set()
        for b in skel(k)['blocks']:
            i=b.get('id')
            if not i: continue
            ids.add(i);v=a.get(i)
            if empty(v):
                if not b.get('opt') and not(b.get('only')=='kinship' and not kin): bad.append(f"missing {i}: {b.get('q','')[:70]}")
                continue
            t=b['t']
            if t=='pick' and v not in b['o']: bad.append(f"{i}: must be one of {b['o']}")
            if t=='multi' and [x for x in v if x not in b['o'] and not x.startswith('Other')]: bad.append(f'{i}: unknown choice')
            if t=='table' and any(len(r)!=len(b['cols']) for r in v): bad.append(f"{i}: each row needs {len(b['cols'])} cells")
            if t=='grid' and [c for c in b['cells'] if empty(v.get(c))]: bad.append(f'{i}: every domain needs text')
        bad+=[f'unknown id {x}' for x in a if x not in ids]
    s=json.dumps(a,ensure_ascii=False)
    if re.search('[–—]',s): bad.append('contains a long dash; use a comma, period or "to"')
    if re.search(r'\b\d{3}-\d{2}-\d{4}\b',s): bad.append('contains a Social Security number; remove it')
    if re.search(r'\b(TBD|TODO|lorem|AI|Claude|chatbot|language model)\b',s): bad.append('contains placeholder or tool wording')
    # Ms. Orr, Dec 12, 2026: a finished document never names its sources or how it was prepared
    if re.search(r'(?i)\b(according to (the|our|a) (record|file|home assessment|document|addend|quarterl|visit note|case note|portal)|per the (record|file|home assessment|addendum|portal|visit note|case note)|(records?|the file|the portal|documentation) (shows?|reflects?|indicates?|reviewed)|based on (a |the )?(review of )?(the )?(record|file|portal|documents?)|was (drafted|generated|prepared) (from|using|by))',s): bad.append('names a source or how it was prepared; state the fact plainly')
    if k=='plan72': bad+=plan72_words(a)
    if k in('admission','addendum'): bad+=words(a,DEEP,('docs','a174','a175','a189'))
    return bad
P72=[(r"\b(immediate|short[- ]term) goals?\b",'goals wording; Ms. Orr leaves goals out of the 72-hour plan'),
 (r"\b(unknown|not (yet )?known|to be determined|not yet|pending|outstanding|at this time|unclear|undetermined|N/A)\b",'open or unfinished wording; state what is known, or leave it out and list it in your reply'),
 (r"\b(not (included|provided|available|received|documented)|no (record|documentation|information) (of|on|about|was|is|has))\b",'points out a gap; leave it out and list it in your reply'),
 (r"\b(appears? to|seems? to|possibly|probably|presumably|might)\b",'hedging; state the fact plainly'),
 (r"\b(audit|methodology|as of the date (of )?this plan|user[- ]provided|template)\b",'method or preparation wording'),
 (r"\bthe (child|youth|minor)\b(?! (placing|protective|care))",'use the first name'),
 (r"\b\w+n['\u2019]t\b",'contraction'),
 (r"\b(medical|dental|exam\w*|check-?ups?|screening|CANS|assessment|service plan|health steps)\b[^.\n]{0,90}\b(due|no later than|deadline|within (\d+|three|seven|ten|thirty) (business |calendar )?(days?|hours?)|by (\d{1,2}/\d|(January|February|March|April|May|June|July|August|September|October|November|December) \d))",'gives a due date for a medical, dental, CANS or plan item')]
DEEP=[x for x in P72 if 'goals wording' not in x[1] and 'gives a due date' not in x[1] and 'first name' not in x[1]]
LEFT=re.compile(r"\[[^\]\n]{0,60}(insert|name|date|enter|add|fill|select|choose|tbd|here)[^\]\n]{0,60}\]|\{\{|\bX{3,}\b|\?\?+|<<|\blorem\b",re.I)
def leftovers(d):
    '''what must never be in a finished Word file: highlighting, brackets to fill in, question marks left as a note'''
    bad=[];parts=[d.element.body]+[x._element for sec in d.sections for x in(sec.header,sec.footer)]
    for el in parts:
        for r in el.iter(qn('w:r')):
            t=''.join(x.text or '' for x in r.iter(qn('w:t')));pr=r.find(qn('w:rPr'))
            if t.strip() and pr is not None:
                h=pr.find(qn('w:highlight'));sh=pr.find(qn('w:shd'))
                if (h is not None and h.get(qn('w:val'))!='none') or (sh is not None and (sh.get(qn('w:fill')) or '').upper() in('FFFF00','FFFF99','FFF200')): bad.append('highlighted text: '+t[:60])
        for q in el.iter(qn('w:p')):
            m=LEFT.search(''.join(x.text or '' for x in q.iter(qn('w:t'))))
            if m: bad.append('left to fill in: '+m.group(0)[:60])
        if any(True for _ in el.iter(qn('w:comment'),qn('w:commentReference'),qn('w:ins'),qn('w:del'))): bad.append('a comment or tracked change')
    return bad
def plan72_words(a): return words(a,P72)
def words(a,rules,skip=('docs',)):
    out=[]
    def walk(i,v):
        if isinstance(v,str):
            for p,why in rules:
                m=re.search(p,v,re.I)
                if m: out.append(f'{i}: "{m.group(0)[:70]}": {why}')
        elif isinstance(v,dict): [walk(f'{i} {x}',y) for x,y in v.items()]
        elif isinstance(v,list): [walk(i,y) for y in v]
    [walk(i,v) for i,v in a.items() if i not in skip and v not in('Not known','N/A')];return out
AUDIT72="""SECOND PASS, required before you send this 72-hour plan. Open the PDF and check each line against the sources, not against your own draft:
 1. Every name, date, phone number, address, diagnosis, medicine and dose matches the newest record or the case manager's answer. Age is right on the placement date.
 2. Child, caregivers, caseworker, contractor, legal status, level of care and permanency goal are the same everywhere in the plan.
 3. Every safety concern, supervision need, history and allergy a source supports is stated, calmly, with what the home does about it.
 4. Nothing was invented, softened or promised. No background check or sitter is promised.
 5. No goals section, no medical, dental or CANS due dates, no gaps, hedging, sources or preparation wording.
 6. Only documents that were really read are checked. No other placed child is named except siblings.
 7. Each page looks clean: no split boxes, blank areas or cut-off text.
Fix, rebuild and repeat until all seven pass. In your final reply say the second pass was done and list anything under "Needs a person"."""
AUDIT_ALL="""SECOND PASS, required before you send this document. Read the finished PDF from the first page to the last as a Texas licensing investigator who knows nothing about this child or family:
 1. Every name, date, age, address, diagnosis, medicine and dose matches the newest record or the staff member's answer, and is the same everywhere.
 2. Nothing sounds unfinished: no blank lines, half sentences, bare N/A, unknown, pending, to be determined, at this time, highlighting or notes to self. Every N/A says why.
 3. No hedging: appears, seems, possibly, might, probably. State the fact, or leave it out and list it in your reply.
 4. Nothing shows how the document was made: no sources, records, portal, template, audit, software or AI.
 5. Proactive: every concern, need or risk is stated calmly and has what Benevolent House or the caregivers do about it. No concern was left out or softened to read better.
 6. Nothing was invented or promised, and no background check is claimed that is not on file.
 7. No other foster child is named in a child's own document unless that child is a sibling: write "another youth in the home".
 8. Each page looks clean: no split boxes, empty rows, repeated sentences or cut-off text.
Fix, rebuild and repeat until all eight pass. In your final reply say the second pass was done and list anything under "Needs a person"."""
def shade(c,h):
    e=OxmlElement('w:shd');e.set(qn('w:val'),'clear');e.set(qn('w:fill'),h);c._tc.get_or_add_tcPr().append(e)
def field(p,f):
    for t,x in(('begin',0),('',f),('end',0)):
        r=p.add_run();r.font.size=Pt(8);r.font.color.rgb=GR
        if t: e=OxmlElement('w:fldChar');e.set(qn('w:fldCharType'),t)
        else: e=OxmlElement('w:instrText');e.set(qn('xml:space'),'preserve');e.text=x
        r._r.append(e)
class Doc:
    def __init__(s,title,sub,meta):
        d=s.d=Document();c=d.sections[0];c.page_width,c.page_height=Inches(8.5),Inches(11);c.left_margin=c.right_margin=Inches(.9);c.top_margin=Inches(1.15);c.header_distance=Inches(.4);c.bottom_margin=Inches(.8)
        st=d.styles['Normal'];st.font.name='Calibri';st.font.size=Pt(11);st.paragraph_format.space_after=Pt(6);st.element.rPr.rFonts.set(qn('w:eastAsia'),'Calibri')
        for n,z in(('Title',20),('Heading 1',13),('Heading 2',11.5)):
            x=d.styles[n];x.font.name='Calibri';x.font.size=Pt(z);x.font.bold=True;x.font.color.rgb=G if n!='Title' else RGBColor(0x22,0x22,0x22)
            rf=x.element.get_or_add_rPr().get_or_add_rFonts();[rf.attrib.pop(qn(q),None) for q in('w:asciiTheme','w:hAnsiTheme','w:eastAsiaTheme','w:cstheme')];rf.set(qn('w:ascii'),'Calibri');rf.set(qn('w:hAnsi'),'Calibri')
        d.styles['Heading 1'].paragraph_format.space_before=Pt(14);d.styles['Heading 2'].paragraph_format.space_before=Pt(8)
        for b in d.styles['Title'].element.iter(qn('w:pBdr')): b.getparent().remove(b);break
        p=c.header.paragraphs[0];p.alignment=AL.CENTER
        p.add_run().add_picture(H+'/../../bh-logo.png',height=Inches(.55))
        p=c.footer.paragraphs[0];p.alignment=AL.CENTER;r=p.add_run('PO Box 2518  |  Red Oak, Texas 75154  |  (214) 774-4871  |  Page ');r.font.size=Pt(8);r.font.color.rgb=GR
        field(p,'PAGE');r=p.add_run(' of ');r.font.size=Pt(8);r.font.color.rgb=GR;field(p,'NUMPAGES')
        p=d.add_paragraph(title,style='Title');p.alignment=AL.CENTER;p.paragraph_format.space_after=Pt(2)
        if sub: p=d.add_paragraph();p.alignment=AL.CENTER;r=p.add_run(sub);r.italic=True;r.font.size=Pt(9)
        cp=d.core_properties;cp.author=cp.last_modified_by='Benevolent House';cp.title=meta;cp.comments='';cp.keywords=''
        s.kv=[]
    def flush(s):
        if not s.kv: return
        k=s.kv;s.kv=[];t=s.d.add_table(rows=0,cols=2);t.style='Table Grid';s.pale(t)
        for i in range(0,len(k),2):
            c=t.add_row().cells
            for j,(q,v) in enumerate(k[i:i+2]): p=c[j].paragraphs[0];p.paragraph_format.space_after=Pt(2);p.add_run(q.rstrip(':')+': ').bold=True;p.add_run(v)
        s.gap()
    def pale(s,t):
        b=OxmlElement('w:tblBorders')
        for n in('top','left','bottom','right','insideH','insideV'): e=OxmlElement('w:'+n);[e.set(qn('w:'+a),v) for a,v in(('val','single'),('sz','4'),('color','CFC5B8'))];b.append(e)
        t._tbl.tblPr.append(b)
    def gap(s): p=s.d.add_paragraph();p.paragraph_format.space_after=Pt(2);p.paragraph_format.line_spacing=Pt(6)
    def h(s,x,l=1): s.flush();s.d.add_heading(x,l)
    def q(s,x):
        if x: p=s.d.add_paragraph();p.paragraph_format.keep_with_next=True;p.paragraph_format.space_after=Pt(1);p.add_run(x).bold=True
    def text(s,q,v):
        s.flush();s.q(q)
        for x in str(v).split('\n'):
            if x.strip(): s.d.add_paragraph(x.strip())
    def line(s,q,v): s.flush();p=s.d.add_paragraph();p.add_run(q.rstrip()+' ').bold=True;p.add_run(v)
    def table(s,q,cols,rows):
        s.flush();s.q(q);t=s.d.add_table(rows=1,cols=len(cols));t.style='Table Grid';s.pale(t)
        for c,x in zip(t.rows[0].cells,cols): shade(c,'E8F1EB');p=c.paragraphs[0];p.paragraph_format.space_after=Pt(1);r=p.add_run(x);r.bold=True;r.font.size=Pt(10)
        e=OxmlElement('w:tblHeader');t.rows[0]._tr.get_or_add_trPr().append(e)
        for z in rows:
            R=t.add_row();R._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
            for c,x in zip(R.cells,z): p=c.paragraphs[0];p.paragraph_format.space_after=Pt(1);p.add_run(str(x)).font.size=Pt(10)
        s.gap()
    def picks(s,q,o,v,multi=False):
        s.flush();v=v if multi else [v];extra=[x for x in v if x not in o]
        if multi: s.q(q);p=s.d.add_paragraph()
        else: p=s.d.add_paragraph();p.add_run(q+'  ').bold=True
        for x in o:
            m=x in v or(x=='Other' and extra);p.add_run(('☒ ' if m else '☐ ')+(extra[0] if x=='Other' and extra else x)+'    ')
    def grid(s,cells,v):
        s.flush();t=s.d.add_table(rows=0,cols=2);t.style='Table Grid';s.pale(t)
        for i in range(0,len(cells),2):
            for c,n in zip(t.add_row().cells,cells[i:i+2]): r=c.paragraphs[0].add_run(n);r.bold=True;r.font.color.rgb=G;c.add_paragraph(v[n])
        s.gap()
    def sign(s,w,sig):
        s.flush();s.d.add_heading('Signatures',1);t=s.d.add_table(rows=0,cols=3);s.pale(t)
        for l,n,at in(('Case manager',w.get('confirmed_name') if w.get('doc') else w['submitted_name'],w.get('confirmed_at') if w.get('doc') else w['submitted_at']),('Approved by',w['approved_name'],w['approved_at'])):
            z=re.sub(',.*','',str(n or '').lower()).split();k=ROLE.get(z[0]+' '+z[-1]) if z else None
            if not n or not at: raise SystemExit(f'{l}: name or date missing')
            k=k or (n,'Benevolent House',None)
            R=t.add_row();R._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'));c=R.cells;c[0].paragraphs[0].add_run(l).bold=True;im=sig.get(k[2])
            if k[2] and not im: raise SystemExit(f'{l}: signature image missing')
            if im:
                pic=c[0].add_paragraph().add_run().add_picture(io.BytesIO(base64.b64decode(im.split(',')[-1])),height=Inches(.5))
                if pic.width>Inches(1.85): pic.height=int(pic.height*Inches(1.85)/pic.width);pic.width=Inches(1.85)  # never wider than its box
            else: c[0].add_paragraph('Confirmed electronically in the Benevolent House portal')
            c[1].paragraphs[0].add_run(k[0]).bold=True;c[1].add_paragraph(k[1]);c[2].paragraphs[0].add_run('Date: '+day(at))
def day(at): 
    d=datetime.datetime.fromisoformat(at.replace('Z','+00:00')).astimezone(zoneinfo.ZoneInfo('America/Chicago'));return f'{d.month}/{d.day}/{d.year}'
def make(k,a,meta,item=None,sig=None,kin=False):
    if k in W3:
        S=skel(k);D=Doc(S['title'],S.get('subkin') if kin and S.get('subkin') else S['sub'],meta)
        if k=='addendum': # Dec 11, 2026 (Ms. Orr): the addendum's effective date is the date of the change, shown at the top
            ev=(item or {}).get('event_date') if isinstance(item,dict) else None
            try: ed=datetime.date.fromisoformat(ev).strftime('%B %-d, %Y') if ev else str(a.get('date') or '')
            except Exception: ed=str(a.get('date') or '')
            if ed: p=D.d.add_paragraph();p.alignment=AL.CENTER;r=p.add_run('Effective date: '+ed);r.bold=True;r.font.size=Pt(11)
        for b in S['blocks']:
            t=b['t'];v=a.get(b.get('id'))
            if t in('part','section'): D.h(b['x']);continue
            if t=='sub': D.h(b['x'],2);continue
            if empty(v): continue
            if t=='kv': D.kv.append((b['q'],str(v)))
            elif t=='text': D.text(b['q'],v)
            elif t=='inline': D.line(b['q'],v)
            elif t=='pick': D.picks(b['q'],b['o'],v)
            elif t=='multi': D.picks(b['q'],b['o'],v,True)
            elif t=='table': D.table(b.get('q',''),b['cols'],v)
            elif t=='grid': D.grid(b['cells'],v)
    else: # the portal's own printed summary, as HTML from forms.mjs
        from lxml import html
        r=html.fromstring(a);T=lambda e:'\n'.join(x.strip() for x in e.text_content().split('\n')).strip();D=Doc(T(r.xpath('//*[contains(@class,"mast")]//*[@class="t"]')[0]),'',meta);q=''
        for e in r.xpath('//div[contains(@class,"pwdoc")]//*[self::h2 or self::h3 or self::p or self::table or @class="kt"]'):
            c=e.get('class') or ''
            if e.xpath('ancestor::table') or e.xpath('ancestor::*[contains(@class,"mast") or contains(@class,"draft")]'): continue
            if e.tag=='h2' or c=='kt':
                if T(e).lower().startswith('signature'): break
                D.h(T(e));q=''
            elif e.tag=='h3': q=T(e)
            elif e.tag=='p':
                if T(e): D.text(q,T(e))
                q=''
            elif c=='k':
                for z in e.xpath('.//tr'):
                    t=[T(x) for x in z.xpath('./td')]
                    for m in range(0,len(t)-1,2):
                        if t[m] and t[m+1]: D.kv.append((t[m],t[m+1]))
                D.flush()
            elif e.xpath('.//thead'): D.table(q,[T(x) for x in e.xpath('.//th')],[[T(x) for x in z.xpath('./td')] for z in e.xpath('.//tbody/tr')]);q=''
    D.flush()
    if item: D.sign(item,sig or {})
    return D.d
def save(d,out,name):
    left=leftovers(d)
    if left: sys.exit('not finished:\n'+'\n'.join(left))
    os.makedirs(out,exist_ok=True);f=f'{out}/{name}.docx';d.save(f)
    subprocess.run(['soffice','--headless','--convert-to','pdf:writer_pdf_Export','--outdir',out,f],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    from pypdf import PdfReader,PdfWriter
    p=f'{out}/{name}.pdf';w=PdfWriter(clone_from=p);w.metadata=None;w.add_metadata({'/Author':'Benevolent House','/Title':d.core_properties.title,'/Creator':'Benevolent House','/Producer':'Benevolent House'});w.write(p);print(f,p,len(w.pages),'pages')
if __name__=='__main__':
    KIN='--kinship' in sys.argv;sys.argv=[x for x in sys.argv if x!='--kinship'];m,k,f=sys.argv[1:4];J=json.load(open(f,encoding='utf-8'))
    if m=='final':
        w=J['item']
        if w['status']!='approved' or w['kind']!=k: raise SystemExit('not approved')
        a=w['doc'] if k in W3 else subprocess.run(['node',H+'/forms.mjs','html',f],check=True,capture_output=True,text=True).stdout
        if not a: raise SystemExit('no document content')
    elif k not in W3:
        if m not in('draft','check') or J.get('item',{}).get('kind')!=k or not J['item'].get('doc'): raise SystemExit('a summary draft needs ITEM.json with the finalized answers in item.doc')
        a=subprocess.run(['node',H+'/forms.mjs','html',f],check=True,capture_output=True,text=True).stdout;w=None
    else: a=J;w=None
    kin=bool((J.get('child') or {}).get('kinship_home') or (k=='addendum' and any(x.get('kinship_home') for x in J.get('placements_in_home') or []))) if m=='final' else KIN
    bad=check(k,a if k in W3 else J['item']['doc'],kin) if m!='final' else []
    if m=='check': print('\n'.join(bad) or 'OK');sys.exit(bool(bad))
    if bad: sys.exit('\n'.join(bad))
    save(make(k,a,sys.argv[5],w,J.get('signatures') if w else None,kin),sys.argv[4],sys.argv[5])
    if m=='draft':
        if k not in W3: print('\n'.join('Look at '+x for x in words(J['item']['doc'],DEEP,('docs','kids','cert'))))
        print(AUDIT72 if k=='plan72' else AUDIT_ALL)
