#!/usr/bin/env python3
"""Encrypt a private geomorphology grade for GitHub Pages using only the published RSA public key.
Usage: python encrypt_result.py KEYRING.json PRIVATE_RESULT.json OUT-result.enc.json
Never commit PRIVATE_RESULT.json, a password, or an unencrypted private key.
"""
import argparse, base64, hashlib, json, os, re
from pathlib import Path
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def b64(b): return base64.b64encode(b).decode("ascii")
def unb64(s): return base64.b64decode(s, validate=True)
def validate_grade(d):
    assert type(d["day"]) is int and d["day"] >= 1 and d["sourceDay"] == d["day"]
    rows=d["rows"]
    fill,choice,fill_points,essay_points=(10,6,5,10) if d["day"]>=4 else (8,0,8,18)
    n=fill+choice+2
    assert len(rows)==n and [r["number"] for r in rows]==list(range(1,n+1))
    for i,r in enumerate(rows):
        assert type(r["score"]) is int and 0<=r["score"]<=(fill_points if i<fill+choice else essay_points)
        assert r["method"] in ("자력 인출","자료 참고")
        assert r["method"]!="자료 참고" or r["score"]==0
        assert all(isinstance(r[k],str) for k in ("answer","correct","explanation","material"))
        if i<fill:
            assert isinstance(r["accepted"],list) and 1<=len(r["accepted"])<=20 and all(isinstance(x,str) and 0<len(x.strip())<=300 for x in r["accepted"])
        elif i<fill+choice:
            assert r["correctChoice"] in ("A","B","C","D","E") and r["answer"] in ("","A","B","C","D","E","미응답")
            assert r["score"]==(5 if r["answer"]==r["correctChoice"] and r["method"]=="자력 인출" else 0)
        else:
            assert isinstance(r["rubric"],list) and 1<=len(r["rubric"])<=10
            assert all(isinstance(x["label"],str) and x["label"].strip() and type(x["max"]) is int and 1<=x["max"]<=essay_points for x in r["rubric"])
            assert sum(x["max"] for x in r["rubric"])==essay_points
    assert d["fillScore"]==sum(r["score"] for r in rows[:fill])
    if choice: assert d["choiceScore"]==sum(r["score"] for r in rows[fill:fill+choice])
    assert d["essayScore"]==sum(r["score"] for r in rows[fill+choice:])
    assert d["score"]==d["fillScore"]+d.get("choiceScore",0)+d["essayScore"]
    assert d["self"]==sum(r["method"]=="자력 인출" for r in rows)
    assert d["reference"]==sum(r["method"]=="자료 참고" for r in rows)
    assert isinstance(d["note"],str) and isinstance(d["reviewNote"],str)
    assert re.fullmatch(r"\d{4}-\d{2}-\d{2}",d["gradedDate"])
def read_public_key(k):
    assert k["version"]==1 and k["publicKey"]["algorithm"]=="RSA-OAEP-3072-SHA256"
    assert k["privateKey"]["algorithm"]=="AES-256-GCM" and k["privateKey"]["kdf"]=="PBKDF2-SHA256"
    assert k["privateKey"]["iterations"]==1_000_000
    assert len(unb64(k["privateKey"]["salt"]))==32 and len(unb64(k["privateKey"]["iv"]))==12 and len(unb64(k["privateKey"]["ciphertext"]))>16
    spki=unb64(k["publicKey"]["spki"])
    keyid=base64.urlsafe_b64encode(hashlib.sha256(spki).digest()).rstrip(b"=").decode("ascii")
    assert keyid==k["keyId"]
    pub=serialization.load_der_public_key(spki)
    assert isinstance(pub,rsa.RSAPublicKey) and pub.key_size==3072
    return keyid,pub
def encrypt(keyring,grade):
    validate_grade(grade)
    keyid,pub=read_public_key(keyring)
    day,source=grade["day"],grade["sourceDay"]
    key=os.urandom(32);iv=os.urandom(12)
    aad=f"geomorphology-result-v1:{keyid}:{day}:{source}".encode()
    ciphertext=AESGCM(key).encrypt(iv,json.dumps(grade,ensure_ascii=False,separators=(",",":")).encode(),aad)
    wrapped=pub.encrypt(key,padding.OAEP(mgf=padding.MGF1(hashes.SHA256()),algorithm=hashes.SHA256(),label=None))
    return {"version":1,"keyId":keyid,"day":day,"sourceDay":source,"algorithm":"RSA-OAEP-256+A256GCM","wrappedKey":b64(wrapped),"iv":b64(iv),"ciphertext":b64(ciphertext)}
if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("keyring",type=Path);p.add_argument("grade",type=Path);p.add_argument("output",type=Path)
    args=p.parse_args()
    if args.output.resolve() in (args.grade.resolve(),args.keyring.resolve()):
        p.error("output must not overwrite an input")
    k=json.loads(args.keyring.read_text(encoding="utf-8"));g=json.loads(args.grade.read_text(encoding="utf-8"))
    e=encrypt(k,g)
    if args.output.name!=f"day-{g['day']:03d}-result.enc.json":p.error("wrong output filename for grade day")
    args.output.write_text(json.dumps(e,indent=2)+"\n",encoding="utf-8")
    print(f"Encrypted and validated DAY {g['day']}; only the ciphertext envelope may be published.")

