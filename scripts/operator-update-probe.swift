// company-operator-update-v1：本机证明用的小程序（scripts/prove-operator-update.sh 编它和 desk/mac-app/src/OperatorPack.swift，
// 不进运营版）。运营版里做的两步，原样一步一步跑：
//   operator-update-probe <格子目录> check <id>   进了这家、登录以后在后台做的那步（OpUpdate.check）
//   operator-update-probe <格子目录> apply <id>   下次进这家、启动之前做的那步（OpUpdate.applyStaged）
import Foundation

let a = CommandLine.arguments
guard a.count == 4 else {
  print("usage: operator-update-probe <base> check|apply <id>")
  exit(2)
}
Op.base = a[1]
let id = a[3]
switch a[2] {
case "check":
  guard let s = Op.load().sites.first(where: { $0.id == id }) else {
    print("PROBE_FAIL=no-site")
    exit(2)
  }
  print(OpUpdate.check(s))
case "apply":
  print("OPUPDATE_APPLY=\(OpUpdate.applyStaged(id) ? 1 : 0) mark=\(OpUpdate.mark(Op.pack(id)))")
default:
  print("usage: operator-update-probe <base> check|apply <id>")
  exit(2)
}
