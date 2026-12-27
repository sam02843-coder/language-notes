#!/usr/bin/env python3
"""Encrypt a private geography grade for GitHub Pages using only the published RSA public key.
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
    assert type(d["day"]) is int and d["day"] >= 1
    assert type(d["sourceDay"]) is int and d["sourceDay"] == d["day"] + 42
    rows=d["rows"]
    assert len(rows)==20 and [r["number"] for r in rows]==list(range(1,21))
    assert all(type(r["koScore"]) is int and 0<=r["koScore"]<=3 and type(r["enScore"]) is int and 0<=r["enScore"]<=2 and r["method"] in ("자력 인출","자료 참고") for r in rows)
    assert all(set(("number","ko","en","correctKo","correctEn","koScore","enScore","method","clue","explanation","material")) <= r.keys() for r in rows)
    assert d["koScore"]==sum(r["koScore"] for r in rows)
    assert d["enScore"]==sum(r["enScore"] for r in rows)
    for r in rows:
        if r.get("type")=="choice":
            assert r["koScore"]==0 and r["enScore"]==0
            assert r["ko"]==r["en"]==r["correctKo"]==r["correctEn"]==""
            assert isinstance(r["choice"],str) and re.fullmatch(r"[A-E]?",r["choice"])
            assert isinstance(r["correctChoice"],str) and re.fullmatch(r"[A-E]",r["correctChoice"])
            assert type(r["choiceScore"]) is int and r["choiceScore"]==(5 if r["choice"]==r["correctChoice"] else 0)
        else:
            assert r.get("choiceScore",0)==0
    choice_total=sum(r.get("choiceScore",0) for r in rows)
    assert d.get("choiceScore",0)==choice_total
    assert d["score"]==d["koScore"]+d["enScore"]+choice_total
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
    aad=f"geography-result-v1:{keyid}:{day}:{source}".encode()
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
