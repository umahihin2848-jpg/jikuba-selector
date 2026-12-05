/* User-defined operation scope, not a probability model. Historical records remain valid. */
(function(root){"use strict";
 const VERSION="operation-scope-20261206-v1";
 const norm=x=>String(x??"").normalize("NFKC").trim();
 function check(surface,distance){
  if(!["ダ","ダート"].includes(norm(surface)))return {ok:true,reason:""};
  const d=Number(norm(distance));
  if(!Number.isInteger(d)||d<=0)return {ok:false,reason:"ダートの距離を確認してください",pending:true};
  if(d>=1800)return {ok:false,reason:"ダート1800m以上は運用対象外",pending:false};
  return {ok:true,reason:""};
 }
 root.RSAOperationScopeV1=Object.freeze({VERSION,check});
})(typeof window!=="undefined"?window:globalThis);
