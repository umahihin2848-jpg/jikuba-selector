"""Private TARGET result teacher adapter; no forecasts, no individual output unless explicitly requested."""
import argparse,csv,collections,datetime,json,pathlib,unicodedata
VENUE=dict(zip('札幌 函館 福島 新潟 東京 中山 中京 京都 阪神 小倉'.split(),[f'{n:02}' for n in range(1,11)]))
GRADES={'67','115','131','163','179','195'}
def norm(x):return unicodedata.normalize('NFKC',x).strip()
def load(path):
 groups=collections.defaultdict(list); rejected=collections.Counter()
 with open(path,encoding='cp932',newline='') as f:
  reader=csv.DictReader(f)
  required={'年','月','日','場所','レース番号','レース名','頭数','馬番','馬名','確定着順','異常コード','人気順','上がり3Fタイム','コースコード','クラスコード'}
  if not required.issubset(reader.fieldnames):raise ValueError('missing TARGET columns: '+str(required-set(reader.fieldnames)))
  for a in reader:
   try:
    yr=int(a['年']);yr+=2000 if yr<100 else 0
    d=datetime.date(yr,int(a['月']),int(a['日']));n=int(a['レース番号'])
    if not 1<=n<=12:raise ValueError()
    key=d.strftime('%Y%m%d')+VENUE[norm(a['場所'])]+f'{n:02}'
   except (ValueError,KeyError):rejected['invalid race key']+=1;continue
   groups[key].append(a)
 teachers=[]
 for k,rows in groups.items():
  try:
   vals={(norm(a['レース名']),int(a['頭数']),norm(a['コースコード']),norm(a['クラスコード'])) for a in rows}
   if len(vals)!=1:raise ValueError('conflicting race metadata')
   _,field,course,grade=next(iter(vals))
   if not 12<=field<=18 or course in ('2','3') or grade not in GRADES:raise ValueError('out of scope')
   if len(rows)!=field:raise ValueError('field count mismatch')
   runners=[];nos=set();names=set();ranks=set();pops=set()
   for a in rows:
    no=int(a['馬番']);name=''.join(norm(a['馬名']).split());rank=int(a['確定着順']);pop=int(a['人気順']);late=float(a['上がり3Fタイム'])
    if not 1<=no<=18 or no in nos or not name or name in names:raise ValueError('invalid roster')
    if not 1<=rank<=field or rank in ranks or norm(a['異常コード']) not in ('0','00'):raise ValueError('abnormal or tied results')
    if not 1<=pop<=field or pop in pops or not 25<=late<=65:raise ValueError('invalid closing/popularity')
    nos.add(no);names.add(name);ranks.add(rank);pops.add(pop)
    runners.append({'no':no,'name':name,'last3f':late,'finalPopularity':pop})
   teachers.append({'raceKey':k,'confirmed':True,'runners':runners})
  except (ValueError,KeyError) as e:rejected[str(e)]+=1
 return teachers,dict(rejected),len(groups)
if __name__=='__main__':
 p=argparse.ArgumentParser();p.add_argument('target',type=pathlib.Path);p.add_argument('--private-output',type=pathlib.Path);a=p.parse_args()
 t,r,n=load(a.target);print(json.dumps({'source_races':n,'eligible_teacher_races':len(t),'excluded':r,'note':'teacher readiness only, not a prospective prediction'},ensure_ascii=False,indent=2))
 if a.private_output:
  with a.private_output.open('x',encoding='utf8') as f:json.dump(t,f,ensure_ascii=False)
