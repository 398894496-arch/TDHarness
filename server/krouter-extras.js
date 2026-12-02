// company-krouter-semantic-v1: KRouter's optional extras on a TDH server (the user, 2026-12-01: 「要装新的功能」「默认启用」).
//
// KRouter 3.x finds a page asked about in other words (semantic recall, a local embedding model) and lets a small
// cross-encoder decide the order (passage reranking). Both need the `fastembed` package and two models on this
// machine; nothing is sent anywhere. KRouter keeps them under the user's home; on a TDH server the services run as
// SYSTEM and the installer as an administrator, so they live in one place both read:
//
//   <runtime>\krouter-extras\venv                   the Python environment with fastembed
//   <runtime>\krouter-extras\models\semantic   jina-embeddings-v2-base-zh (fp16)
//   <runtime>\krouter-extras\models\rerank     jina-reranker-v2-base-multilingual (int8)
//
// On by default once they are there: the knowledge search (knowledge-search.js) and the nightly (krouter-nightly.js)
// then run KRouter with that Python and tell it where the models are. Not there, or TDH_KROUTER_EXTRAS=0: KRouter runs
// as before, by wording only. `scripts/prove-krouter-semantic.js`.
'use strict';

const fs = require('fs');
const path = require('path');

function extras(runtime) {
  if (process.env.TDH_KROUTER_EXTRAS === '0') return null;
  const dir = process.env.TDH_KROUTER_EXTRAS_DIR || path.join(runtime, 'krouter-extras');
  const venv = path.join(dir, 'venv');
  const python = [path.join(venv, 'Scripts', 'python.exe'), path.join(venv, 'bin', 'python')].find((p) => fs.existsSync(p));
  const semantic = path.join(dir, 'models', 'semantic');
  const rerank = path.join(dir, 'models', 'rerank');
  // The embedding model is what makes it worth switching Python; the reranker is KRouter's to find or not.
  if (!python || !fs.existsSync(path.join(semantic, 'onnx', 'model.onnx'))) return null;
  return {
    dir,
    python,
    env: { KROUTER_EXTRAS_VENV: venv, KROUTER_SEMANTIC_MODEL: semantic, KROUTER_RERANK_MODEL: rerank },
  };
}

module.exports = { extras };
