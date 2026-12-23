#!/usr/bin/env python3
"""Benevolent House service plan (ISP) builder: initial and review plans in the Benevolent House layout.
  isp.py read  OLD.docx PLAN.json                 a finished plan's Word file as PLAN.json (start a review from the last plan)
  isp.py blank PLAN.json                          an empty initial plan (every section and line, no answers)
  isp.py check PLAN.json                          what is missing or wrong; "Look at" lines are for judgment, the rest must be fixed
  isp.py build PLAN.json OUTDIR NAME              Word and PDF with every signature line blank
  isp.py sign  PLAN.json SIGN.json OUTDIR NAME    the same plan with signatures: SIGN.json = {"people":[{"role","name","signed_name","signed_on"}],"agency":[{"name","image","on"}]}
PLAN.json = {"child","sections":[{"b":banner,"rows":[{"l":label,"v":text} | {"n":green heading,"v":text} | {"g":"GOAL #1"}]}],"people":[{"role","name","expl","date","copy"}]}
OTHER FOSTER CHILDREN (Ms. Orr, Dec 23, 2026): PLAN.json must also have "others":["First Last", ...], every foster child in the home (children_in_home) who is NOT this child's
sibling, or [] when there is none. Their names are refused anywhere in the plan: write "another youth in the home" (or "the other youth"). Siblings, caregivers and household members are named as usual.
Replace the names an older plan used, and keep the sentence true and complete, including supervision and safety between the two youth.
Text: one paragraph per line; **words** prints bold (used for a short lead-in)."""
import sys,json,os,re,io,base64,copy,subprocess,datetime
from docx import Document
from docx.shared import Pt,Inches,RGBColor,Emu
from docx.enum.text import WD_ALIGN_PARAGRAPH as AL
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
H=os.path.dirname(os.path.abspath(__file__))
C=lambda h:RGBColor.from_string(h)
PL={'expl':'If no participation, explain:','date':'Date of Participation:','copy':'Date copy provided:'}
def cell_text(c):
    out=[]
    for p in c.findall(qn('w:p')):
        s=''
        for r in p.iter(qn('w:r')):
            t=''.join((x.text or '') if x.tag==qn('w:t') else ' ' for x in r if x.tag in(qn('w:t'),qn('w:tab'),qn('w:br')))
            if not t: continue
            pr=r.find(qn('w:rPr'));b=pr is not None and pr.find(qn('w:b')) is not None and pr.find(qn('w:b')).get(qn('w:val')) not in('0','false')
            s+=f'**{t}**' if b and t.strip() else t
        s=s.replace('****','').strip()
        if s: out.append(s)
    return out
plain=lambda s:s.replace('**','').strip()
def read(f):
    d=Document(f);P={'child':'','sections':[],'people':[]}
    for t in d.element.body.findall(qn('w:tbl')):
        rows=[[cell_text(c) for c in r.findall(qn('w:tc'))] for r in t.findall(qn('w:tr'))]
        labs=[plain(r[0][0]) if r and r[0] else '' for r in rows]
        if len(rows[0])==2 and any(x.startswith('Signature') for x in labs):
            g=lambda k:next(('\n'.join(r[1]) for r,l in zip(rows,labs) if l.rstrip(':').lower()==k.rstrip(':').lower() and len(r)>1),'')
            P['people'].append({'role':labs[0],'name':plain(' '.join(rows[0][1])) if len(rows[0])>1 else '','expl':g(PL['expl']),'date':g(PL['date']),'copy':g(PL['copy'])});continue
        ban=not any(rows[0][1:]) and len(rows[0][0])==1 and labs[0].upper()==labs[0] # older plans keep the green heading in a table of its own, so the next table starts with an answer
        if ban or not P['sections']: S={'b':labs[0],'rows':[]};P['sections'].append(S);rows,labs=rows[1:],labs[1:]
        else: S=P['sections'][-1]
        hd=None
        for r,l in zip(rows,labs):
            if len(r)>2: # a list of medicines with several columns: one line each, every column named
                if hd is None or len(hd)!=len(r) or all(x and x[0].startswith('**') for x in r): hd=[plain(' '.join(x)) for x in r];continue
                S['rows'].append({'l':l,'v':'. '.join(f"{h}: {plain(' '.join(x)).rstrip('.')}" for h,x in list(zip(hd,r))[1:] if x)+'.'});continue
            if len(r)>1: S['rows'].append({'l':l,'v':'\n'.join(r[1])})
            elif re.match(r'GOAL #?\d',l): S['rows'].append({'g':l})
            elif r and r[0]: S['rows'].append({'n':l,'v':'\n'.join(r[0][1:])} if len(l)<130 and r[0][0].startswith('**') and r[0][0].endswith('**') and len(r[0])>1 else {'n':'','v':'\n'.join(r[0])})
        for r in S['rows']:
            if re.match(r"Child's Full (Legal )?Name",r.get('l') or ''): P['child']=r['v']
        for i,r in enumerate(S['rows']): # older plans keep the child's signature lines inside the last section
            if (r.get('l') or '').startswith('Signature') and i:
                q={'role':S['rows'][i-1]['l'],'name':S['rows'][i-1]['v'],'expl':'','date':'','copy':''};n=i+1
                for x in S['rows'][i+1:]:
                    k=next((k for k,v in PL.items() if v.rstrip(':').lower()==(x.get('l') or '').rstrip(':').lower()),None)
                    if not k: break
                    q[k]=x['v'];n+=1
                P['people'].append(q);S['rows'][i-1:n]=[];break
    return P
def shade(c,h):
    e=OxmlElement('w:shd');e.set(qn('w:val'),'clear');e.set(qn('w:color'),'auto');e.set(qn('w:fill'),h);c._tc.get_or_add_tcPr().append(e)
def margins(c,tb,lr):
    m=OxmlElement('w:tcMar')
    for n,v in(('top',tb),('left',lr),('bottom',tb),('right',lr)): e=OxmlElement('w:'+n);e.set(qn('w:w'),str(v));e.set(qn('w:type'),'dxa');m.append(e)
    c._tc.get_or_add_tcPr().append(m)
def run(p,t,b=False,sz=8.5,color=None,i=False):
    r=p.add_run(t);r.bold=b or None;r.italic=i or None;r.font.size=Pt(sz)
    if color: r.font.color.rgb=C(color)
    return r
def fill(c,v,first=None,sz=8.5):
    p=c.paragraphs[0];ps=[x for x in str(v).split('\n') if x.strip()]
    if first: run(p,first,True,sz,'2E7D4F');p.paragraph_format.space_after=Pt(2);p=None
    for k,x in enumerate(ps):
        if p is None or k: p=c.add_paragraph()
        for j,s in enumerate(x.split('**')):
            if s: run(p,s,j%2==1,sz)
        p.paragraph_format.space_after=Pt(3 if k<len(ps)-1 else 0)
        p=p
def field(p,f):
    for t in('begin','instr','end'):
        r=run(p,'',sz=7,color='999999')
        if t=='instr': e=OxmlElement('w:instrText');e.set(qn('xml:space'),'preserve');e.text=f
        else: e=OxmlElement('w:fldChar');e.set(qn('w:fldCharType'),t)
        r._r.append(e)
class Plan:
    def __init__(s,P):
        d=s.d=Document();x=d.sections[0];x.page_width,x.page_height=Inches(8.5),Inches(11);x.left_margin=x.right_margin=x.top_margin=x.bottom_margin=Inches(.5);x.header_distance=x.footer_distance=Inches(.25)
        n=d.styles['Normal'];n.font.name='Arial';n.font.size=Pt(8.5);n.element.rPr.rFonts.set(qn('w:eastAsia'),'Arial');n.paragraph_format.space_after=Pt(0);n.paragraph_format.space_before=Pt(0)
        p=x.header.paragraphs[0];p.alignment=AL.RIGHT;run(p,f"Benevolent House  |  Single Child's Plan of Service  |  {P['child']}",sz=7,color='999999',i=True)
        p=x.footer.paragraphs[0];p.alignment=AL.CENTER;run(p,'Page ',sz=7,color='999999');field(p,'PAGE');run(p,' of ',sz=7,color='999999');field(p,'NUMPAGES')
        p=d.add_paragraph();p.alignment=AL.CENTER;p.paragraph_format.space_after=Pt(5);p.add_run().add_picture(H+'/../../bh-logo.png',height=Inches(.94))
        for t,b,z,c,i,a in(('Benevolent House',True,14,'7B4B2A',False,2),("Single Child's Plan of Service",False,12,'2E7D4F',False,2),("Purpose: This template documents a child's plan of service per Residential Child Care Contract Section 4200.",False,8,'666666',True,1)):
            p=d.add_paragraph();p.alignment=AL.CENTER;p.paragraph_format.space_after=Pt(a);run(p,t,b,z,c,i)
        cp=d.core_properties;cp.author=cp.last_modified_by='Benevolent House';cp.title=f"Single Child's Plan of Service, {P['child']}";cp.comments='';cp.keywords=''
    def table(s):
        p=s.d.add_paragraph();p.paragraph_format.space_before=Pt(4);p.paragraph_format.line_spacing=Pt(6)
        t=s.d.add_table(rows=0,cols=2);t.autofit=False;b=OxmlElement('w:tblBorders')
        for n in('top','left','bottom','right','insideH','insideV'): e=OxmlElement('w:'+n);[e.set(qn('w:'+a),v) for a,v in(('val','single'),('sz','4'),('space','0'),('color','8B8B6B'))];b.append(e)
        t._tbl.tblPr.append(b);g=t._tbl.tblGrid.findall(qn('w:gridCol'));g[0].set(qn('w:w'),'3200');g[1].set(qn('w:w'),'7600');return t
    def row(s,t,keep=True):
        r=t.add_row();c=r.cells;c[0].width,c[1].width=Emu(3200*635),Emu(7600*635)
        if keep: r._tr.get_or_add_trPr().append(OxmlElement('w:cantSplit'))
        return c
    def pair(s,t,l,v,tb=30):
        c=s.row(t,len(str(v))<900);shade(c[0],'F0F5EE');margins(c[0],tb,80);margins(c[1],tb,80);run(c[0].paragraphs[0],l,True);fill(c[1],v);return c
    def section(s,S):
        t=s.table();c=s.row(t);m=c[0].merge(c[1]);shade(m,'2E7D4F');margins(m,50,120);p=m.paragraphs[0];p.alignment=AL.CENTER;p.paragraph_format.keep_with_next=True;run(p,S['b'],True,9.5,'FFFFFF')
        for r in S['rows']:
            if 'g' in r: c=s.row(t);m=c[0].merge(c[1]);shade(m,'FAF8F5');margins(m,30,80);m.paragraphs[0].paragraph_format.keep_with_next=True;run(m.paragraphs[0],r['g'],True,8.5,'7B4B2A')
            elif 'l' in r: s.pair(t,r['l'],r['v'])
            else: c=s.row(t,False);m=c[0].merge(c[1]);margins(m,40,80);fill(m,r['v'],r.get('n'))
    def person(s,q,sg=None,agency=None):
        t=s.table();c=s.row(t);shade(c[0],'F0F5EE');[margins(x,25,80) for x in c];run(c[0].paragraphs[0],q['role'],True);run(c[1].paragraphs[0],q['name'])
        c=s.row(t);shade(c[0],'F0F5EE');[margins(x,25,80) for x in c];run(c[0].paragraphs[0],'Signature:',True);p=c[1].paragraphs[0]
        if agency:
            for a in agency:
                im=io.BytesIO(base64.b64decode(a['image'].split(',')[-1]));pic=p.add_run().add_picture(im,height=Inches(.42))
                if pic.width>Inches(1.6): pic.height=int(pic.height*Inches(1.6)/pic.width);pic.width=Inches(1.6)
                run(p,f"  {a['name']}, {a['on']}      ",sz=7.5)
        elif sg:
            for k,g in enumerate(sg):
                if k: p=c[1].add_paragraph()
                r=run(p,g['signed_name'],sz=15,i=True);r.font.name='Times New Roman';run(p,f"    Signed electronically {g['signed_on']}",sz=7.5,color='444444')
        else: p.paragraph_format.space_after=Pt(16)
        for k in('expl','date','copy'):
            if q.get(k): s.pair(t,PL[k],q[k],25)
        for rw in t.rows[:-1]:
            for x in rw.cells:
                for z in x.paragraphs: z.paragraph_format.keep_with_next=True
nk=lambda x:re.sub('[^a-z]','',str(x).lower())
def make(P,G=None):
    D=Plan(P);[D.section(S) for S in P['sections']]
    for q in P['people']:
        ag=nk(q['role']).startswith('agencycasemanager');sg=[g for g in (G or {}).get('people',[]) if g.get('signed_name') and nk(g['role'])==nk(q['role'])]
        D.person(q,sg,(G or {}).get('agency') if ag else None)
    b=D.d.element.body;T=b.findall(qn('w:tbl'));n=len(P['people'])
    if n and P['sections'] and not P['sections'][-1]['rows'] and len(T)>n: # the signature pages start on a new page, under their heading
        from docx.text.paragraph import Paragraph
        e=T[-n-1].getprevious()
        if e is not None and e.tag==qn('w:p'): Paragraph(e,D.d).paragraph_format.page_break_before=True
    return D.d
def save(d,out,name):
    from build import leftovers
    left=leftovers(d)
    if left: sys.exit('not finished:\n'+'\n'.join(left))
    os.makedirs(out,exist_ok=True);f=f'{out}/{name}.docx';d.save(f)
    subprocess.run(['soffice','--headless','--convert-to','pdf:writer_pdf_Export','--outdir',out,f],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    from pypdf import PdfReader,PdfWriter
    p=f'{out}/{name}.pdf';w=PdfWriter(clone_from=p);w.metadata=None;w.add_metadata({'/Author':'Benevolent House','/Title':d.core_properties.title,'/Creator':'Benevolent House','/Producer':'Benevolent House'});w.write(p);print(f,p,len(w.pages),'pages')
MUST=[(r'[\u2013\u2014]','long dash'),(r"\b\w+n['\u2019]t\b",'contraction'),(r'\b(TBD|TODO|lorem|AI|Claude|chatbot|language model|Otter)\b','placeholder or tool wording'),
 (r'(?i)\b(according to (the|our) (record|file|home assessment|transcript|common application|portal)|per the (record|file|home assessment|common application|portal|transcript)|(the file|the portal|documentation|records) (shows?|reflects?|indicates?))\b','names a source; state the fact plainly'),
 (r'(?i)\b(unknown|to be determined|undetermined|not documented|no information available)\b','open or unfinished wording'),(r'\bMS 74[89]\.\d+','old standard number'),(r'\b\d{3}-\d{2}-\d{4}\b','Social Security number'),(r'(?i)benevolent house child placing agency','agency name is Benevolent House only')]
LOOK=[(r'(?i)\btranscripts?\b','fine for a school transcript; never the meeting transcript'),(r'(?i)\b(pending|outstanding|at this time|appears? to|seems? to|possibly|probably|might|unclear)\b','hedging or unfinished'),(r'(?i)\bthe (child|youth|minor)\b','use the first name'),(r'Haddie Mashburn (will|is responsible|agrees)','word follow-up as Benevolent House')]
GOAL=['Goal Statement','Target Date','Criteria for Achievement','Planned Interventions','Frequency','Responsible Party','Progress Summary']
NEED={'Child information':'child.?s information','Placement':'placement information','Prior adoption or guardianship':'prior adoption','Permanency':'permanency','Child history':'child history','Family and genetic history':'genetic history','Strengths':'strengths, interests','Visitation':'visitation','Basic needs':'basic needs','Intellectual and developmental':'intellectual','Education':'education','Emotional, therapeutic and psychological':'emotional','Trafficking questions':'trafficking','Behavior management':'behavior management','Juvenile justice':'juvenile','Pregnant or parenting':'pregnan','Health care':'health care','Medications':'medication','Dental':'dental','Vision':'vision','Hearing':'hearing','Supervision':'supervision','Social and recreational':'recreational','Adulthood, 13 and older':'age 13','High risk behavior':'high risk','Treatment services':'treatment services','Adulthood, 14 and older':'age 14','Support to caregivers':'support services','Respite':'respite','Travel':'travel','Discharge':'discharge','Participation':'participation'}
def check(P):
    bad,look=[],[];heads=' | '.join([S['b'] for S in P['sections']]+[str(r.get('l') or r.get('n') or '') for S in P['sections'] for r in S['rows']]).lower()
    bad+=['missing section: '+k for k,v in NEED.items() if not re.search(v,heads)]
    if sum(1 for S in P['sections'] for r in S['rows'] if 'g' in r)<5: bad.append('fewer than 5 goals')
    roles=' '.join(q['role'] for q in P['people']).lower()
    bad+=[f'missing signature block: {k}' for k in("child's mother","child's father",'caregiver','agency case manager','attorney ad litem','casa') if k not in roles]
    if not any(q['role'].strip().lower()=='child' for q in P['people']): bad.append('missing signature block: Child')
    def one(w,v):
        if not str(v or '').strip(): bad.append(w+': empty');return
        if re.fullmatch(r'\s*N/?A\.?\s*',v): bad.append(w+': a bare N/A; say why')
        for p,y in MUST:
            m=re.search(p,v)
            if m: bad.append(f'{w}: "{v[max(0,m.start()-25):m.end()+25]}": {y}')
        for p,y in LOOK:
            m=re.search(p,v)
            if m: look.append(f'Look at {w}: "{v[max(0,m.start()-30):m.end()+30]}": {y}')
    for S in P['sections']:
        g='';got=[]
        for r in S['rows']+[{'g':''}]:
            if 'g' in r:
                if g: bad+= [f"{S['b']} {g}: missing {x}" for x in GOAL if x not in got]
                g=r['g'];got=[]
            else:
                if r.get('l'): got.append(r['l'])
                one(f"{S['b']} > {g+' ' if g else ''}{r.get('l') or r.get('n') or 'text'}",r['v'])
    for q in P['people']:
        one(q['role']+' > name',q['name']);[one(f"{q['role']} > {PL[k]}",q[k]) for k in('date','copy') if k in q]
    if not isinstance(P.get('others'),list): bad.append('"others" is missing: list the foster children in the home who are not siblings, or [] if there are none')
    else:
        T=[(f"{S['b']} > {r.get('l') or r.get('n') or 'text'}",str(r.get('v') or '')) for S in P['sections'] for r in S['rows']]+[(q['role'],' '.join(str(v or '') for v in q.values())) for q in P['people']]
        own=set(re.findall(r"[A-Za-z'\-]{3,}",P.get('child') or ''))
        for o in P['others']:
            w=[x for x in re.findall(r"[A-Za-z'\-]{3,}",o) if x not in own]
            for k,v in T:
                for x in w[:1]:
                    m=re.search(r'\b'+re.escape(x)+r"(?![a-z])",v)
                    if m: bad.append(f'{k}: names another foster child ("{v[max(0,m.start()-25):m.end()+15]}"); write "another youth in the home"')
    if not P.get('child'): bad.append("child's full name is missing")
    return bad,look
if __name__=='__main__':
    m,a=sys.argv[1],sys.argv[2:]
    J=lambda f:json.load(open(f,encoding='utf-8'));W=lambda f,o:json.dump(o,open(f,'w',encoding='utf-8'),ensure_ascii=False,indent=1)
    if m=='read': W(a[1],read(a[0]))
    elif m=='blank': W(a[0],J(H+'/isp.json'))
    elif m=='check': b,l=check(J(a[0]));print('\n'.join(b+l) or 'OK');sys.exit(bool(b))
    elif m=='build':
        b,l=check(J(a[0]))
        if b: sys.exit('\n'.join(b))
        save(make(J(a[0])),a[1],a[2])
    elif m=='sign': save(make(J(a[0]),J(a[1])),a[2],a[3])
