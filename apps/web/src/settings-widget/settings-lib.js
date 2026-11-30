var ei = { exports: {} }, G = {};
var vv;
function xy() {
  if (vv) return G;
  vv = 1;
  var _ = /* @__PURE__ */ Symbol.for("react.transitional.element"), il = /* @__PURE__ */ Symbol.for("react.portal"), O = /* @__PURE__ */ Symbol.for("react.fragment"), d = /* @__PURE__ */ Symbol.for("react.strict_mode"), Dl = /* @__PURE__ */ Symbol.for("react.profiler"), Rl = /* @__PURE__ */ Symbol.for("react.consumer"), gl = /* @__PURE__ */ Symbol.for("react.context"), sl = /* @__PURE__ */ Symbol.for("react.forward_ref"), C = /* @__PURE__ */ Symbol.for("react.suspense"), A = /* @__PURE__ */ Symbol.for("react.memo"), W = /* @__PURE__ */ Symbol.for("react.lazy"), H = /* @__PURE__ */ Symbol.for("react.activity"), F = Symbol.iterator;
  function Zl(m) {
    return m === null || typeof m != "object" ? null : (m = F && m[F] || m["@@iterator"], typeof m == "function" ? m : null);
  }
  var Ql = {
    isMounted: function() {
      return !1;
    },
    enqueueForceUpdate: function() {
    },
    enqueueReplaceState: function() {
    },
    enqueueSetState: function() {
    }
  }, Sl = Object.assign, zt = {};
  function Vl(m, T, U) {
    this.props = m, this.context = T, this.refs = zt, this.updater = U || Ql;
  }
  Vl.prototype.isReactComponent = {}, Vl.prototype.setState = function(m, T) {
    if (typeof m != "object" && typeof m != "function" && m != null)
      throw Error(
        "takes an object of state variables to update or a function which returns an object of state variables."
      );
    this.updater.enqueueSetState(this, m, T, "setState");
  }, Vl.prototype.forceUpdate = function(m) {
    this.updater.enqueueForceUpdate(this, m, "forceUpdate");
  };
  function Mt() {
  }
  Mt.prototype = Vl.prototype;
  function pl(m, T, U) {
    this.props = m, this.context = T, this.refs = zt, this.updater = U || Ql;
  }
  var Ll = pl.prototype = new Mt();
  Ll.constructor = pl, Sl(Ll, Vl.prototype), Ll.isPureReactComponent = !0;
  var mt = Array.isArray;
  function Cl() {
  }
  var b = { H: null, A: null, T: null, S: null }, Z = Object.prototype.hasOwnProperty;
  function bl(m, T, U) {
    var N = U.ref;
    return {
      $$typeof: _,
      type: m,
      key: T,
      ref: N !== void 0 ? N : null,
      props: U
    };
  }
  function Pl(m, T) {
    return bl(m.type, T, m.props);
  }
  function Ml(m) {
    return typeof m == "object" && m !== null && m.$$typeof === _;
  }
  function yl(m) {
    var T = { "=": "=0", ":": "=2" };
    return "$" + m.replace(/[=:]/g, function(U) {
      return T[U];
    });
  }
  var za = /\/+/g;
  function Ht(m, T) {
    return typeof m == "object" && m !== null && m.key != null ? yl("" + m.key) : T.toString(36);
  }
  function Tt(m) {
    switch (m.status) {
      case "fulfilled":
        return m.value;
      case "rejected":
        throw m.reason;
      default:
        switch (typeof m.status == "string" ? m.then(Cl, Cl) : (m.status = "pending", m.then(
          function(T) {
            m.status === "pending" && (m.status = "fulfilled", m.value = T);
          },
          function(T) {
            m.status === "pending" && (m.status = "rejected", m.reason = T);
          }
        )), m.status) {
          case "fulfilled":
            return m.value;
          case "rejected":
            throw m.reason;
        }
    }
    throw m;
  }
  function r(m, T, U, N, X) {
    var V = typeof m;
    (V === "undefined" || V === "boolean") && (m = null);
    var P = !1;
    if (m === null) P = !0;
    else
      switch (V) {
        case "bigint":
        case "string":
        case "number":
          P = !0;
          break;
        case "object":
          switch (m.$$typeof) {
            case _:
            case il:
              P = !0;
              break;
            case W:
              return P = m._init, r(
                P(m._payload),
                T,
                U,
                N,
                X
              );
          }
      }
    if (P)
      return X = X(m), P = N === "" ? "." + Ht(m, 0) : N, mt(X) ? (U = "", P != null && (U = P.replace(za, "$&/") + "/"), r(X, T, U, "", function(Mu) {
        return Mu;
      })) : X != null && (Ml(X) && (X = Pl(
        X,
        U + (X.key == null || m && m.key === X.key ? "" : ("" + X.key).replace(
          za,
          "$&/"
        ) + "/") + P
      )), T.push(X)), 1;
    P = 0;
    var Kl = N === "" ? "." : N + ":";
    if (mt(m))
      for (var rl = 0; rl < m.length; rl++)
        N = m[rl], V = Kl + Ht(N, rl), P += r(
          N,
          T,
          U,
          V,
          X
        );
    else if (rl = Zl(m), typeof rl == "function")
      for (m = rl.call(m), rl = 0; !(N = m.next()).done; )
        N = N.value, V = Kl + Ht(N, rl++), P += r(
          N,
          T,
          U,
          V,
          X
        );
    else if (V === "object") {
      if (typeof m.then == "function")
        return r(
          Tt(m),
          T,
          U,
          N,
          X
        );
      throw T = String(m), Error(
        "Objects are not valid as a React child (found: " + (T === "[object Object]" ? "object with keys {" + Object.keys(m).join(", ") + "}" : T) + "). If you meant to render a collection of children, use an array instead."
      );
    }
    return P;
  }
  function M(m, T, U) {
    if (m == null) return m;
    var N = [], X = 0;
    return r(m, N, "", "", function(V) {
      return T.call(U, V, X++);
    }), N;
  }
  function Y(m) {
    if (m._status === -1) {
      var T = m._result;
      T = T(), T.then(
        function(U) {
          (m._status === 0 || m._status === -1) && (m._status = 1, m._result = U);
        },
        function(U) {
          (m._status === 0 || m._status === -1) && (m._status = 2, m._result = U);
        }
      ), m._status === -1 && (m._status = 0, m._result = T);
    }
    if (m._status === 1) return m._result.default;
    throw m._result;
  }
  var al = typeof reportError == "function" ? reportError : function(m) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var T = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof m == "object" && m !== null && typeof m.message == "string" ? String(m.message) : String(m),
        error: m
      });
      if (!window.dispatchEvent(T)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", m);
      return;
    }
    console.error(m);
  }, fl = {
    map: M,
    forEach: function(m, T, U) {
      M(
        m,
        function() {
          T.apply(this, arguments);
        },
        U
      );
    },
    count: function(m) {
      var T = 0;
      return M(m, function() {
        T++;
      }), T;
    },
    toArray: function(m) {
      return M(m, function(T) {
        return T;
      }) || [];
    },
    only: function(m) {
      if (!Ml(m))
        throw Error(
          "React.Children.only expected to receive a single React element child."
        );
      return m;
    }
  };
  return G.Activity = H, G.Children = fl, G.Component = Vl, G.Fragment = O, G.Profiler = Dl, G.PureComponent = pl, G.StrictMode = d, G.Suspense = C, G.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = b, G.__COMPILER_RUNTIME = {
    __proto__: null,
    c: function(m) {
      return b.H.useMemoCache(m);
    }
  }, G.cache = function(m) {
    return function() {
      return m.apply(null, arguments);
    };
  }, G.cacheSignal = function() {
    return null;
  }, G.cloneElement = function(m, T, U) {
    if (m == null)
      throw Error(
        "The argument must be a React element, but you passed " + m + "."
      );
    var N = Sl({}, m.props), X = m.key;
    if (T != null)
      for (V in T.key !== void 0 && (X = "" + T.key), T)
        !Z.call(T, V) || V === "key" || V === "__self" || V === "__source" || V === "ref" && T.ref === void 0 || (N[V] = T[V]);
    var V = arguments.length - 2;
    if (V === 1) N.children = U;
    else if (1 < V) {
      for (var P = Array(V), Kl = 0; Kl < V; Kl++)
        P[Kl] = arguments[Kl + 2];
      N.children = P;
    }
    return bl(m.type, X, N);
  }, G.createContext = function(m) {
    return m = {
      $$typeof: gl,
      _currentValue: m,
      _currentValue2: m,
      _threadCount: 0,
      Provider: null,
      Consumer: null
    }, m.Provider = m, m.Consumer = {
      $$typeof: Rl,
      _context: m
    }, m;
  }, G.createElement = function(m, T, U) {
    var N, X = {}, V = null;
    if (T != null)
      for (N in T.key !== void 0 && (V = "" + T.key), T)
        Z.call(T, N) && N !== "key" && N !== "__self" && N !== "__source" && (X[N] = T[N]);
    var P = arguments.length - 2;
    if (P === 1) X.children = U;
    else if (1 < P) {
      for (var Kl = Array(P), rl = 0; rl < P; rl++)
        Kl[rl] = arguments[rl + 2];
      X.children = Kl;
    }
    if (m && m.defaultProps)
      for (N in P = m.defaultProps, P)
        X[N] === void 0 && (X[N] = P[N]);
    return bl(m, V, X);
  }, G.createRef = function() {
    return { current: null };
  }, G.forwardRef = function(m) {
    return { $$typeof: sl, render: m };
  }, G.isValidElement = Ml, G.lazy = function(m) {
    return {
      $$typeof: W,
      _payload: { _status: -1, _result: m },
      _init: Y
    };
  }, G.memo = function(m, T) {
    return {
      $$typeof: A,
      type: m,
      compare: T === void 0 ? null : T
    };
  }, G.startTransition = function(m) {
    var T = b.T, U = {};
    b.T = U;
    try {
      var N = m(), X = b.S;
      X !== null && X(U, N), typeof N == "object" && N !== null && typeof N.then == "function" && N.then(Cl, al);
    } catch (V) {
      al(V);
    } finally {
      T !== null && U.types !== null && (T.types = U.types), b.T = T;
    }
  }, G.unstable_useCacheRefresh = function() {
    return b.H.useCacheRefresh();
  }, G.use = function(m) {
    return b.H.use(m);
  }, G.useActionState = function(m, T, U) {
    return b.H.useActionState(m, T, U);
  }, G.useCallback = function(m, T) {
    return b.H.useCallback(m, T);
  }, G.useContext = function(m) {
    return b.H.useContext(m);
  }, G.useDebugValue = function() {
  }, G.useDeferredValue = function(m, T) {
    return b.H.useDeferredValue(m, T);
  }, G.useEffect = function(m, T) {
    return b.H.useEffect(m, T);
  }, G.useEffectEvent = function(m) {
    return b.H.useEffectEvent(m);
  }, G.useId = function() {
    return b.H.useId();
  }, G.useImperativeHandle = function(m, T, U) {
    return b.H.useImperativeHandle(m, T, U);
  }, G.useInsertionEffect = function(m, T) {
    return b.H.useInsertionEffect(m, T);
  }, G.useLayoutEffect = function(m, T) {
    return b.H.useLayoutEffect(m, T);
  }, G.useMemo = function(m, T) {
    return b.H.useMemo(m, T);
  }, G.useOptimistic = function(m, T) {
    return b.H.useOptimistic(m, T);
  }, G.useReducer = function(m, T, U) {
    return b.H.useReducer(m, T, U);
  }, G.useRef = function(m) {
    return b.H.useRef(m);
  }, G.useState = function(m) {
    return b.H.useState(m);
  }, G.useSyncExternalStore = function(m, T, U) {
    return b.H.useSyncExternalStore(
      m,
      T,
      U
    );
  }, G.useTransition = function() {
    return b.H.useTransition();
  }, G.version = "19.2.8", G;
}
var dv;
function si() {
  return dv || (dv = 1, ei.exports = xy()), ei.exports;
}
var p = si(), ni = { exports: {} }, re = {}, fi = { exports: {} }, ci = {};
var yv;
function Ly() {
  return yv || (yv = 1, (function(_) {
    function il(r, M) {
      var Y = r.length;
      r.push(M);
      l: for (; 0 < Y; ) {
        var al = Y - 1 >>> 1, fl = r[al];
        if (0 < Dl(fl, M))
          r[al] = M, r[Y] = fl, Y = al;
        else break l;
      }
    }
    function O(r) {
      return r.length === 0 ? null : r[0];
    }
    function d(r) {
      if (r.length === 0) return null;
      var M = r[0], Y = r.pop();
      if (Y !== M) {
        r[0] = Y;
        l: for (var al = 0, fl = r.length, m = fl >>> 1; al < m; ) {
          var T = 2 * (al + 1) - 1, U = r[T], N = T + 1, X = r[N];
          if (0 > Dl(U, Y))
            N < fl && 0 > Dl(X, U) ? (r[al] = X, r[N] = Y, al = N) : (r[al] = U, r[T] = Y, al = T);
          else if (N < fl && 0 > Dl(X, Y))
            r[al] = X, r[N] = Y, al = N;
          else break l;
        }
      }
      return M;
    }
    function Dl(r, M) {
      var Y = r.sortIndex - M.sortIndex;
      return Y !== 0 ? Y : r.id - M.id;
    }
    if (_.unstable_now = void 0, typeof performance == "object" && typeof performance.now == "function") {
      var Rl = performance;
      _.unstable_now = function() {
        return Rl.now();
      };
    } else {
      var gl = Date, sl = gl.now();
      _.unstable_now = function() {
        return gl.now() - sl;
      };
    }
    var C = [], A = [], W = 1, H = null, F = 3, Zl = !1, Ql = !1, Sl = !1, zt = !1, Vl = typeof setTimeout == "function" ? setTimeout : null, Mt = typeof clearTimeout == "function" ? clearTimeout : null, pl = typeof setImmediate < "u" ? setImmediate : null;
    function Ll(r) {
      for (var M = O(A); M !== null; ) {
        if (M.callback === null) d(A);
        else if (M.startTime <= r)
          d(A), M.sortIndex = M.expirationTime, il(C, M);
        else break;
        M = O(A);
      }
    }
    function mt(r) {
      if (Sl = !1, Ll(r), !Ql)
        if (O(C) !== null)
          Ql = !0, Cl || (Cl = !0, yl());
        else {
          var M = O(A);
          M !== null && Tt(mt, M.startTime - r);
        }
    }
    var Cl = !1, b = -1, Z = 5, bl = -1;
    function Pl() {
      return zt ? !0 : !(_.unstable_now() - bl < Z);
    }
    function Ml() {
      if (zt = !1, Cl) {
        var r = _.unstable_now();
        bl = r;
        var M = !0;
        try {
          l: {
            Ql = !1, Sl && (Sl = !1, Mt(b), b = -1), Zl = !0;
            var Y = F;
            try {
              t: {
                for (Ll(r), H = O(C); H !== null && !(H.expirationTime > r && Pl()); ) {
                  var al = H.callback;
                  if (typeof al == "function") {
                    H.callback = null, F = H.priorityLevel;
                    var fl = al(
                      H.expirationTime <= r
                    );
                    if (r = _.unstable_now(), typeof fl == "function") {
                      H.callback = fl, Ll(r), M = !0;
                      break t;
                    }
                    H === O(C) && d(C), Ll(r);
                  } else d(C);
                  H = O(C);
                }
                if (H !== null) M = !0;
                else {
                  var m = O(A);
                  m !== null && Tt(
                    mt,
                    m.startTime - r
                  ), M = !1;
                }
              }
              break l;
            } finally {
              H = null, F = Y, Zl = !1;
            }
            M = void 0;
          }
        } finally {
          M ? yl() : Cl = !1;
        }
      }
    }
    var yl;
    if (typeof pl == "function")
      yl = function() {
        pl(Ml);
      };
    else if (typeof MessageChannel < "u") {
      var za = new MessageChannel(), Ht = za.port2;
      za.port1.onmessage = Ml, yl = function() {
        Ht.postMessage(null);
      };
    } else
      yl = function() {
        Vl(Ml, 0);
      };
    function Tt(r, M) {
      b = Vl(function() {
        r(_.unstable_now());
      }, M);
    }
    _.unstable_IdlePriority = 5, _.unstable_ImmediatePriority = 1, _.unstable_LowPriority = 4, _.unstable_NormalPriority = 3, _.unstable_Profiling = null, _.unstable_UserBlockingPriority = 2, _.unstable_cancelCallback = function(r) {
      r.callback = null;
    }, _.unstable_forceFrameRate = function(r) {
      0 > r || 125 < r ? console.error(
        "forceFrameRate takes a positive int between 0 and 125, forcing frame rates higher than 125 fps is not supported"
      ) : Z = 0 < r ? Math.floor(1e3 / r) : 5;
    }, _.unstable_getCurrentPriorityLevel = function() {
      return F;
    }, _.unstable_next = function(r) {
      switch (F) {
        case 1:
        case 2:
        case 3:
          var M = 3;
          break;
        default:
          M = F;
      }
      var Y = F;
      F = M;
      try {
        return r();
      } finally {
        F = Y;
      }
    }, _.unstable_requestPaint = function() {
      zt = !0;
    }, _.unstable_runWithPriority = function(r, M) {
      switch (r) {
        case 1:
        case 2:
        case 3:
        case 4:
        case 5:
          break;
        default:
          r = 3;
      }
      var Y = F;
      F = r;
      try {
        return M();
      } finally {
        F = Y;
      }
    }, _.unstable_scheduleCallback = function(r, M, Y) {
      var al = _.unstable_now();
      switch (typeof Y == "object" && Y !== null ? (Y = Y.delay, Y = typeof Y == "number" && 0 < Y ? al + Y : al) : Y = al, r) {
        case 1:
          var fl = -1;
          break;
        case 2:
          fl = 250;
          break;
        case 5:
          fl = 1073741823;
          break;
        case 4:
          fl = 1e4;
          break;
        default:
          fl = 5e3;
      }
      return fl = Y + fl, r = {
        id: W++,
        callback: M,
        priorityLevel: r,
        startTime: Y,
        expirationTime: fl,
        sortIndex: -1
      }, Y > al ? (r.sortIndex = Y, il(A, r), O(C) === null && r === O(A) && (Sl ? (Mt(b), b = -1) : Sl = !0, Tt(mt, Y - al))) : (r.sortIndex = fl, il(C, r), Ql || Zl || (Ql = !0, Cl || (Cl = !0, yl()))), r;
    }, _.unstable_shouldYield = Pl, _.unstable_wrapCallback = function(r) {
      var M = F;
      return function() {
        var Y = F;
        F = M;
        try {
          return r.apply(this, arguments);
        } finally {
          F = Y;
        }
      };
    };
  })(ci)), ci;
}
var ov;
function Jy() {
  return ov || (ov = 1, fi.exports = Ly()), fi.exports;
}
var ii = { exports: {} }, jl = {};
var hv;
function wy() {
  if (hv) return jl;
  hv = 1;
  var _ = si();
  function il(C) {
    var A = "https://react.dev/errors/" + C;
    if (1 < arguments.length) {
      A += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var W = 2; W < arguments.length; W++)
        A += "&args[]=" + encodeURIComponent(arguments[W]);
    }
    return "Minified React error #" + C + "; visit " + A + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function O() {
  }
  var d = {
    d: {
      f: O,
      r: function() {
        throw Error(il(522));
      },
      D: O,
      C: O,
      L: O,
      m: O,
      X: O,
      S: O,
      M: O
    },
    p: 0,
    findDOMNode: null
  }, Dl = /* @__PURE__ */ Symbol.for("react.portal");
  function Rl(C, A, W) {
    var H = 3 < arguments.length && arguments[3] !== void 0 ? arguments[3] : null;
    return {
      $$typeof: Dl,
      key: H == null ? null : "" + H,
      children: C,
      containerInfo: A,
      implementation: W
    };
  }
  var gl = _.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE;
  function sl(C, A) {
    if (C === "font") return "";
    if (typeof A == "string")
      return A === "use-credentials" ? A : "";
  }
  return jl.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE = d, jl.createPortal = function(C, A) {
    var W = 2 < arguments.length && arguments[2] !== void 0 ? arguments[2] : null;
    if (!A || A.nodeType !== 1 && A.nodeType !== 9 && A.nodeType !== 11)
      throw Error(il(299));
    return Rl(C, A, null, W);
  }, jl.flushSync = function(C) {
    var A = gl.T, W = d.p;
    try {
      if (gl.T = null, d.p = 2, C) return C();
    } finally {
      gl.T = A, d.p = W, d.d.f();
    }
  }, jl.preconnect = function(C, A) {
    typeof C == "string" && (A ? (A = A.crossOrigin, A = typeof A == "string" ? A === "use-credentials" ? A : "" : void 0) : A = null, d.d.C(C, A));
  }, jl.prefetchDNS = function(C) {
    typeof C == "string" && d.d.D(C);
  }, jl.preinit = function(C, A) {
    if (typeof C == "string" && A && typeof A.as == "string") {
      var W = A.as, H = sl(W, A.crossOrigin), F = typeof A.integrity == "string" ? A.integrity : void 0, Zl = typeof A.fetchPriority == "string" ? A.fetchPriority : void 0;
      W === "style" ? d.d.S(
        C,
        typeof A.precedence == "string" ? A.precedence : void 0,
        {
          crossOrigin: H,
          integrity: F,
          fetchPriority: Zl
        }
      ) : W === "script" && d.d.X(C, {
        crossOrigin: H,
        integrity: F,
        fetchPriority: Zl,
        nonce: typeof A.nonce == "string" ? A.nonce : void 0
      });
    }
  }, jl.preinitModule = function(C, A) {
    if (typeof C == "string")
      if (typeof A == "object" && A !== null) {
        if (A.as == null || A.as === "script") {
          var W = sl(
            A.as,
            A.crossOrigin
          );
          d.d.M(C, {
            crossOrigin: W,
            integrity: typeof A.integrity == "string" ? A.integrity : void 0,
            nonce: typeof A.nonce == "string" ? A.nonce : void 0
          });
        }
      } else A == null && d.d.M(C);
  }, jl.preload = function(C, A) {
    if (typeof C == "string" && typeof A == "object" && A !== null && typeof A.as == "string") {
      var W = A.as, H = sl(W, A.crossOrigin);
      d.d.L(C, W, {
        crossOrigin: H,
        integrity: typeof A.integrity == "string" ? A.integrity : void 0,
        nonce: typeof A.nonce == "string" ? A.nonce : void 0,
        type: typeof A.type == "string" ? A.type : void 0,
        fetchPriority: typeof A.fetchPriority == "string" ? A.fetchPriority : void 0,
        referrerPolicy: typeof A.referrerPolicy == "string" ? A.referrerPolicy : void 0,
        imageSrcSet: typeof A.imageSrcSet == "string" ? A.imageSrcSet : void 0,
        imageSizes: typeof A.imageSizes == "string" ? A.imageSizes : void 0,
        media: typeof A.media == "string" ? A.media : void 0
      });
    }
  }, jl.preloadModule = function(C, A) {
    if (typeof C == "string")
      if (A) {
        var W = sl(A.as, A.crossOrigin);
        d.d.m(C, {
          as: typeof A.as == "string" && A.as !== "script" ? A.as : void 0,
          crossOrigin: W,
          integrity: typeof A.integrity == "string" ? A.integrity : void 0
        });
      } else d.d.m(C);
  }, jl.requestFormReset = function(C) {
    d.d.r(C);
  }, jl.unstable_batchedUpdates = function(C, A) {
    return C(A);
  }, jl.useFormState = function(C, A, W) {
    return gl.H.useFormState(C, A, W);
  }, jl.useFormStatus = function() {
    return gl.H.useHostTransitionStatus();
  }, jl.version = "19.2.8", jl;
}
var gv;
function Wy() {
  if (gv) return ii.exports;
  gv = 1;
  function _() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(_);
      } catch (il) {
        console.error(il);
      }
  }
  return _(), ii.exports = wy(), ii.exports;
}
var Sv;
function $y() {
  if (Sv) return re;
  Sv = 1;
  var _ = Jy(), il = si(), O = Wy();
  function d(l) {
    var t = "https://react.dev/errors/" + l;
    if (1 < arguments.length) {
      t += "?args[]=" + encodeURIComponent(arguments[1]);
      for (var a = 2; a < arguments.length; a++)
        t += "&args[]=" + encodeURIComponent(arguments[a]);
    }
    return "Minified React error #" + l + "; visit " + t + " for the full message or use the non-minified dev environment for full errors and additional helpful warnings.";
  }
  function Dl(l) {
    return !(!l || l.nodeType !== 1 && l.nodeType !== 9 && l.nodeType !== 11);
  }
  function Rl(l) {
    var t = l, a = l;
    if (l.alternate) for (; t.return; ) t = t.return;
    else {
      l = t;
      do
        t = l, (t.flags & 4098) !== 0 && (a = t.return), l = t.return;
      while (l);
    }
    return t.tag === 3 ? a : null;
  }
  function gl(l) {
    if (l.tag === 13) {
      var t = l.memoizedState;
      if (t === null && (l = l.alternate, l !== null && (t = l.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function sl(l) {
    if (l.tag === 31) {
      var t = l.memoizedState;
      if (t === null && (l = l.alternate, l !== null && (t = l.memoizedState)), t !== null) return t.dehydrated;
    }
    return null;
  }
  function C(l) {
    if (Rl(l) !== l)
      throw Error(d(188));
  }
  function A(l) {
    var t = l.alternate;
    if (!t) {
      if (t = Rl(l), t === null) throw Error(d(188));
      return t !== l ? null : l;
    }
    for (var a = l, u = t; ; ) {
      var e = a.return;
      if (e === null) break;
      var n = e.alternate;
      if (n === null) {
        if (u = e.return, u !== null) {
          a = u;
          continue;
        }
        break;
      }
      if (e.child === n.child) {
        for (n = e.child; n; ) {
          if (n === a) return C(e), l;
          if (n === u) return C(e), t;
          n = n.sibling;
        }
        throw Error(d(188));
      }
      if (a.return !== u.return) a = e, u = n;
      else {
        for (var f = !1, c = e.child; c; ) {
          if (c === a) {
            f = !0, a = e, u = n;
            break;
          }
          if (c === u) {
            f = !0, u = e, a = n;
            break;
          }
          c = c.sibling;
        }
        if (!f) {
          for (c = n.child; c; ) {
            if (c === a) {
              f = !0, a = n, u = e;
              break;
            }
            if (c === u) {
              f = !0, u = n, a = e;
              break;
            }
            c = c.sibling;
          }
          if (!f) throw Error(d(189));
        }
      }
      if (a.alternate !== u) throw Error(d(190));
    }
    if (a.tag !== 3) throw Error(d(188));
    return a.stateNode.current === a ? l : t;
  }
  function W(l) {
    var t = l.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return l;
    for (l = l.child; l !== null; ) {
      if (t = W(l), t !== null) return t;
      l = l.sibling;
    }
    return null;
  }
  var H = Object.assign, F = /* @__PURE__ */ Symbol.for("react.element"), Zl = /* @__PURE__ */ Symbol.for("react.transitional.element"), Ql = /* @__PURE__ */ Symbol.for("react.portal"), Sl = /* @__PURE__ */ Symbol.for("react.fragment"), zt = /* @__PURE__ */ Symbol.for("react.strict_mode"), Vl = /* @__PURE__ */ Symbol.for("react.profiler"), Mt = /* @__PURE__ */ Symbol.for("react.consumer"), pl = /* @__PURE__ */ Symbol.for("react.context"), Ll = /* @__PURE__ */ Symbol.for("react.forward_ref"), mt = /* @__PURE__ */ Symbol.for("react.suspense"), Cl = /* @__PURE__ */ Symbol.for("react.suspense_list"), b = /* @__PURE__ */ Symbol.for("react.memo"), Z = /* @__PURE__ */ Symbol.for("react.lazy"), bl = /* @__PURE__ */ Symbol.for("react.activity"), Pl = /* @__PURE__ */ Symbol.for("react.memo_cache_sentinel"), Ml = Symbol.iterator;
  function yl(l) {
    return l === null || typeof l != "object" ? null : (l = Ml && l[Ml] || l["@@iterator"], typeof l == "function" ? l : null);
  }
  var za = /* @__PURE__ */ Symbol.for("react.client.reference");
  function Ht(l) {
    if (l == null) return null;
    if (typeof l == "function")
      return l.$$typeof === za ? null : l.displayName || l.name || null;
    if (typeof l == "string") return l;
    switch (l) {
      case Sl:
        return "Fragment";
      case Vl:
        return "Profiler";
      case zt:
        return "StrictMode";
      case mt:
        return "Suspense";
      case Cl:
        return "SuspenseList";
      case bl:
        return "Activity";
    }
    if (typeof l == "object")
      switch (l.$$typeof) {
        case Ql:
          return "Portal";
        case pl:
          return l.displayName || "Context";
        case Mt:
          return (l._context.displayName || "Context") + ".Consumer";
        case Ll:
          var t = l.render;
          return l = l.displayName, l || (l = t.displayName || t.name || "", l = l !== "" ? "ForwardRef(" + l + ")" : "ForwardRef"), l;
        case b:
          return t = l.displayName || null, t !== null ? t : Ht(l.type) || "Memo";
        case Z:
          t = l._payload, l = l._init;
          try {
            return Ht(l(t));
          } catch {
          }
      }
    return null;
  }
  var Tt = Array.isArray, r = il.__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, M = O.__DOM_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE, Y = {
    pending: !1,
    data: null,
    method: null,
    action: null
  }, al = [], fl = -1;
  function m(l) {
    return { current: l };
  }
  function T(l) {
    0 > fl || (l.current = al[fl], al[fl] = null, fl--);
  }
  function U(l, t) {
    fl++, al[fl] = l.current, l.current = t;
  }
  var N = m(null), X = m(null), V = m(null), P = m(null);
  function Kl(l, t) {
    switch (U(V, t), U(X, l), U(N, null), t.nodeType) {
      case 9:
      case 11:
        l = (l = t.documentElement) && (l = l.namespaceURI) ? qm(l) : 0;
        break;
      default:
        if (l = t.tagName, t = t.namespaceURI)
          t = qm(t), l = Bm(t, l);
        else
          switch (l) {
            case "svg":
              l = 1;
              break;
            case "math":
              l = 2;
              break;
            default:
              l = 0;
          }
    }
    T(N), U(N, l);
  }
  function rl() {
    T(N), T(X), T(V);
  }
  function Mu(l) {
    l.memoizedState !== null && U(P, l);
    var t = N.current, a = Bm(t, l.type);
    t !== a && (U(X, l), U(N, a));
  }
  function Ee(l) {
    X.current === l && (T(N), T(X)), P.current === l && (T(P), he._currentValue = Y);
  }
  var Qn, mi;
  function Ta(l) {
    if (Qn === void 0)
      try {
        throw Error();
      } catch (a) {
        var t = a.stack.trim().match(/\n( *(at )?)/);
        Qn = t && t[1] || "", mi = -1 < a.stack.indexOf(`
    at`) ? " (<anonymous>)" : -1 < a.stack.indexOf("@") ? "@unknown:0:0" : "";
      }
    return `
` + Qn + l + mi;
  }
  var jn = !1;
  function Zn(l, t) {
    if (!l || jn) return "";
    jn = !0;
    var a = Error.prepareStackTrace;
    Error.prepareStackTrace = void 0;
    try {
      var u = {
        DetermineComponentFrameRoot: function() {
          try {
            if (t) {
              var z = function() {
                throw Error();
              };
              if (Object.defineProperty(z.prototype, "props", {
                set: function() {
                  throw Error();
                }
              }), typeof Reflect == "object" && Reflect.construct) {
                try {
                  Reflect.construct(z, []);
                } catch (g) {
                  var h = g;
                }
                Reflect.construct(l, [], z);
              } else {
                try {
                  z.call();
                } catch (g) {
                  h = g;
                }
                l.call(z.prototype);
              }
            } else {
              try {
                throw Error();
              } catch (g) {
                h = g;
              }
              (z = l()) && typeof z.catch == "function" && z.catch(function() {
              });
            }
          } catch (g) {
            if (g && h && typeof g.stack == "string")
              return [g.stack, h.stack];
          }
          return [null, null];
        }
      };
      u.DetermineComponentFrameRoot.displayName = "DetermineComponentFrameRoot";
      var e = Object.getOwnPropertyDescriptor(
        u.DetermineComponentFrameRoot,
        "name"
      );
      e && e.configurable && Object.defineProperty(
        u.DetermineComponentFrameRoot,
        "name",
        { value: "DetermineComponentFrameRoot" }
      );
      var n = u.DetermineComponentFrameRoot(), f = n[0], c = n[1];
      if (f && c) {
        var i = f.split(`
`), o = c.split(`
`);
        for (e = u = 0; u < i.length && !i[u].includes("DetermineComponentFrameRoot"); )
          u++;
        for (; e < o.length && !o[e].includes(
          "DetermineComponentFrameRoot"
        ); )
          e++;
        if (u === i.length || e === o.length)
          for (u = i.length - 1, e = o.length - 1; 1 <= u && 0 <= e && i[u] !== o[e]; )
            e--;
        for (; 1 <= u && 0 <= e; u--, e--)
          if (i[u] !== o[e]) {
            if (u !== 1 || e !== 1)
              do
                if (u--, e--, 0 > e || i[u] !== o[e]) {
                  var S = `
` + i[u].replace(" at new ", " at ");
                  return l.displayName && S.includes("<anonymous>") && (S = S.replace("<anonymous>", l.displayName)), S;
                }
              while (1 <= u && 0 <= e);
            break;
          }
      }
    } finally {
      jn = !1, Error.prepareStackTrace = a;
    }
    return (a = l ? l.displayName || l.name : "") ? Ta(a) : "";
  }
  function zv(l, t) {
    switch (l.tag) {
      case 26:
      case 27:
      case 5:
        return Ta(l.type);
      case 16:
        return Ta("Lazy");
      case 13:
        return l.child !== t && t !== null ? Ta("Suspense Fallback") : Ta("Suspense");
      case 19:
        return Ta("SuspenseList");
      case 0:
      case 15:
        return Zn(l.type, !1);
      case 11:
        return Zn(l.type.render, !1);
      case 1:
        return Zn(l.type, !0);
      case 31:
        return Ta("Activity");
      default:
        return "";
    }
  }
  function vi(l) {
    try {
      var t = "", a = null;
      do
        t += zv(l, a), a = l, l = l.return;
      while (l);
      return t;
    } catch (u) {
      return `
Error generating stack: ` + u.message + `
` + u.stack;
    }
  }
  var Vn = Object.prototype.hasOwnProperty, Kn = _.unstable_scheduleCallback, xn = _.unstable_cancelCallback, Tv = _.unstable_shouldYield, Av = _.unstable_requestPaint, lt = _.unstable_now, _v = _.unstable_getCurrentPriorityLevel, di = _.unstable_ImmediatePriority, yi = _.unstable_UserBlockingPriority, ze = _.unstable_NormalPriority, Ov = _.unstable_LowPriority, oi = _.unstable_IdlePriority, Mv = _.log, Uv = _.unstable_setDisableYieldValue, Uu = null, tt = null;
  function kt(l) {
    if (typeof Mv == "function" && Uv(l), tt && typeof tt.setStrictMode == "function")
      try {
        tt.setStrictMode(Uu, l);
      } catch {
      }
  }
  var at = Math.clz32 ? Math.clz32 : Nv, Dv = Math.log, pv = Math.LN2;
  function Nv(l) {
    return l >>>= 0, l === 0 ? 32 : 31 - (Dv(l) / pv | 0) | 0;
  }
  var Te = 256, Ae = 262144, _e = 4194304;
  function Aa(l) {
    var t = l & 42;
    if (t !== 0) return t;
    switch (l & -l) {
      case 1:
        return 1;
      case 2:
        return 2;
      case 4:
        return 4;
      case 8:
        return 8;
      case 16:
        return 16;
      case 32:
        return 32;
      case 64:
        return 64;
      case 128:
        return 128;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
        return l & 261888;
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return l & 3932160;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return l & 62914560;
      case 67108864:
        return 67108864;
      case 134217728:
        return 134217728;
      case 268435456:
        return 268435456;
      case 536870912:
        return 536870912;
      case 1073741824:
        return 0;
      default:
        return l;
    }
  }
  function Oe(l, t, a) {
    var u = l.pendingLanes;
    if (u === 0) return 0;
    var e = 0, n = l.suspendedLanes, f = l.pingedLanes;
    l = l.warmLanes;
    var c = u & 134217727;
    return c !== 0 ? (u = c & ~n, u !== 0 ? e = Aa(u) : (f &= c, f !== 0 ? e = Aa(f) : a || (a = c & ~l, a !== 0 && (e = Aa(a))))) : (c = u & ~n, c !== 0 ? e = Aa(c) : f !== 0 ? e = Aa(f) : a || (a = u & ~l, a !== 0 && (e = Aa(a)))), e === 0 ? 0 : t !== 0 && t !== e && (t & n) === 0 && (n = e & -e, a = t & -t, n >= a || n === 32 && (a & 4194048) !== 0) ? t : e;
  }
  function Du(l, t) {
    return (l.pendingLanes & ~(l.suspendedLanes & ~l.pingedLanes) & t) === 0;
  }
  function Hv(l, t) {
    switch (l) {
      case 1:
      case 2:
      case 4:
      case 8:
      case 64:
        return t + 250;
      case 16:
      case 32:
      case 128:
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
        return t + 5e3;
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        return -1;
      case 67108864:
      case 134217728:
      case 268435456:
      case 536870912:
      case 1073741824:
        return -1;
      default:
        return -1;
    }
  }
  function hi() {
    var l = _e;
    return _e <<= 1, (_e & 62914560) === 0 && (_e = 4194304), l;
  }
  function Ln(l) {
    for (var t = [], a = 0; 31 > a; a++) t.push(l);
    return t;
  }
  function pu(l, t) {
    l.pendingLanes |= t, t !== 268435456 && (l.suspendedLanes = 0, l.pingedLanes = 0, l.warmLanes = 0);
  }
  function Rv(l, t, a, u, e, n) {
    var f = l.pendingLanes;
    l.pendingLanes = a, l.suspendedLanes = 0, l.pingedLanes = 0, l.warmLanes = 0, l.expiredLanes &= a, l.entangledLanes &= a, l.errorRecoveryDisabledLanes &= a, l.shellSuspendCounter = 0;
    var c = l.entanglements, i = l.expirationTimes, o = l.hiddenUpdates;
    for (a = f & ~a; 0 < a; ) {
      var S = 31 - at(a), z = 1 << S;
      c[S] = 0, i[S] = -1;
      var h = o[S];
      if (h !== null)
        for (o[S] = null, S = 0; S < h.length; S++) {
          var g = h[S];
          g !== null && (g.lane &= -536870913);
        }
      a &= ~z;
    }
    u !== 0 && gi(l, u, 0), n !== 0 && e === 0 && l.tag !== 0 && (l.suspendedLanes |= n & ~(f & ~t));
  }
  function gi(l, t, a) {
    l.pendingLanes |= t, l.suspendedLanes &= ~t;
    var u = 31 - at(t);
    l.entangledLanes |= t, l.entanglements[u] = l.entanglements[u] | 1073741824 | a & 261930;
  }
  function Si(l, t) {
    var a = l.entangledLanes |= t;
    for (l = l.entanglements; a; ) {
      var u = 31 - at(a), e = 1 << u;
      e & t | l[u] & t && (l[u] |= t), a &= ~e;
    }
  }
  function bi(l, t) {
    var a = t & -t;
    return a = (a & 42) !== 0 ? 1 : Jn(a), (a & (l.suspendedLanes | t)) !== 0 ? 0 : a;
  }
  function Jn(l) {
    switch (l) {
      case 2:
        l = 1;
        break;
      case 8:
        l = 4;
        break;
      case 32:
        l = 16;
        break;
      case 256:
      case 512:
      case 1024:
      case 2048:
      case 4096:
      case 8192:
      case 16384:
      case 32768:
      case 65536:
      case 131072:
      case 262144:
      case 524288:
      case 1048576:
      case 2097152:
      case 4194304:
      case 8388608:
      case 16777216:
      case 33554432:
        l = 128;
        break;
      case 268435456:
        l = 134217728;
        break;
      default:
        l = 0;
    }
    return l;
  }
  function wn(l) {
    return l &= -l, 2 < l ? 8 < l ? (l & 134217727) !== 0 ? 32 : 268435456 : 8 : 2;
  }
  function ri() {
    var l = M.p;
    return l !== 0 ? l : (l = window.event, l === void 0 ? 32 : ev(l.type));
  }
  function Ei(l, t) {
    var a = M.p;
    try {
      return M.p = l, t();
    } finally {
      M.p = a;
    }
  }
  var Ft = Math.random().toString(36).slice(2), ql = "__reactFiber$" + Ft, Jl = "__reactProps$" + Ft, Za = "__reactContainer$" + Ft, Wn = "__reactEvents$" + Ft, Cv = "__reactListeners$" + Ft, qv = "__reactHandles$" + Ft, zi = "__reactResources$" + Ft, Nu = "__reactMarker$" + Ft;
  function $n(l) {
    delete l[ql], delete l[Jl], delete l[Wn], delete l[Cv], delete l[qv];
  }
  function Va(l) {
    var t = l[ql];
    if (t) return t;
    for (var a = l.parentNode; a; ) {
      if (t = a[Za] || a[ql]) {
        if (a = t.alternate, t.child !== null || a !== null && a.child !== null)
          for (l = Vm(l); l !== null; ) {
            if (a = l[ql]) return a;
            l = Vm(l);
          }
        return t;
      }
      l = a, a = l.parentNode;
    }
    return null;
  }
  function Ka(l) {
    if (l = l[ql] || l[Za]) {
      var t = l.tag;
      if (t === 5 || t === 6 || t === 13 || t === 31 || t === 26 || t === 27 || t === 3)
        return l;
    }
    return null;
  }
  function Hu(l) {
    var t = l.tag;
    if (t === 5 || t === 26 || t === 27 || t === 6) return l.stateNode;
    throw Error(d(33));
  }
  function xa(l) {
    var t = l[zi];
    return t || (t = l[zi] = { hoistableStyles: /* @__PURE__ */ new Map(), hoistableScripts: /* @__PURE__ */ new Map() }), t;
  }
  function Nl(l) {
    l[Nu] = !0;
  }
  var Ti = /* @__PURE__ */ new Set(), Ai = {};
  function _a(l, t) {
    La(l, t), La(l + "Capture", t);
  }
  function La(l, t) {
    for (Ai[l] = t, l = 0; l < t.length; l++)
      Ti.add(t[l]);
  }
  var Bv = RegExp(
    "^[:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD][:A-Z_a-z\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u037D\\u037F-\\u1FFF\\u200C-\\u200D\\u2070-\\u218F\\u2C00-\\u2FEF\\u3001-\\uD7FF\\uF900-\\uFDCF\\uFDF0-\\uFFFD\\-.0-9\\u00B7\\u0300-\\u036F\\u203F-\\u2040]*$"
  ), _i = {}, Oi = {};
  function Yv(l) {
    return Vn.call(Oi, l) ? !0 : Vn.call(_i, l) ? !1 : Bv.test(l) ? Oi[l] = !0 : (_i[l] = !0, !1);
  }
  function Me(l, t, a) {
    if (Yv(t))
      if (a === null) l.removeAttribute(t);
      else {
        switch (typeof a) {
          case "undefined":
          case "function":
          case "symbol":
            l.removeAttribute(t);
            return;
          case "boolean":
            var u = t.toLowerCase().slice(0, 5);
            if (u !== "data-" && u !== "aria-") {
              l.removeAttribute(t);
              return;
            }
        }
        l.setAttribute(t, "" + a);
      }
  }
  function Ue(l, t, a) {
    if (a === null) l.removeAttribute(t);
    else {
      switch (typeof a) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          l.removeAttribute(t);
          return;
      }
      l.setAttribute(t, "" + a);
    }
  }
  function Rt(l, t, a, u) {
    if (u === null) l.removeAttribute(a);
    else {
      switch (typeof u) {
        case "undefined":
        case "function":
        case "symbol":
        case "boolean":
          l.removeAttribute(a);
          return;
      }
      l.setAttributeNS(t, a, "" + u);
    }
  }
  function vt(l) {
    switch (typeof l) {
      case "bigint":
      case "boolean":
      case "number":
      case "string":
      case "undefined":
        return l;
      case "object":
        return l;
      default:
        return "";
    }
  }
  function Mi(l) {
    var t = l.type;
    return (l = l.nodeName) && l.toLowerCase() === "input" && (t === "checkbox" || t === "radio");
  }
  function Gv(l, t, a) {
    var u = Object.getOwnPropertyDescriptor(
      l.constructor.prototype,
      t
    );
    if (!l.hasOwnProperty(t) && typeof u < "u" && typeof u.get == "function" && typeof u.set == "function") {
      var e = u.get, n = u.set;
      return Object.defineProperty(l, t, {
        configurable: !0,
        get: function() {
          return e.call(this);
        },
        set: function(f) {
          a = "" + f, n.call(this, f);
        }
      }), Object.defineProperty(l, t, {
        enumerable: u.enumerable
      }), {
        getValue: function() {
          return a;
        },
        setValue: function(f) {
          a = "" + f;
        },
        stopTracking: function() {
          l._valueTracker = null, delete l[t];
        }
      };
    }
  }
  function kn(l) {
    if (!l._valueTracker) {
      var t = Mi(l) ? "checked" : "value";
      l._valueTracker = Gv(
        l,
        t,
        "" + l[t]
      );
    }
  }
  function Ui(l) {
    if (!l) return !1;
    var t = l._valueTracker;
    if (!t) return !0;
    var a = t.getValue(), u = "";
    return l && (u = Mi(l) ? l.checked ? "true" : "false" : l.value), l = u, l !== a ? (t.setValue(l), !0) : !1;
  }
  function De(l) {
    if (l = l || (typeof document < "u" ? document : void 0), typeof l > "u") return null;
    try {
      return l.activeElement || l.body;
    } catch {
      return l.body;
    }
  }
  var Xv = /[\n"\\]/g;
  function dt(l) {
    return l.replace(
      Xv,
      function(t) {
        return "\\" + t.charCodeAt(0).toString(16) + " ";
      }
    );
  }
  function Fn(l, t, a, u, e, n, f, c) {
    l.name = "", f != null && typeof f != "function" && typeof f != "symbol" && typeof f != "boolean" ? l.type = f : l.removeAttribute("type"), t != null ? f === "number" ? (t === 0 && l.value === "" || l.value != t) && (l.value = "" + vt(t)) : l.value !== "" + vt(t) && (l.value = "" + vt(t)) : f !== "submit" && f !== "reset" || l.removeAttribute("value"), t != null ? In(l, f, vt(t)) : a != null ? In(l, f, vt(a)) : u != null && l.removeAttribute("value"), e == null && n != null && (l.defaultChecked = !!n), e != null && (l.checked = e && typeof e != "function" && typeof e != "symbol"), c != null && typeof c != "function" && typeof c != "symbol" && typeof c != "boolean" ? l.name = "" + vt(c) : l.removeAttribute("name");
  }
  function Di(l, t, a, u, e, n, f, c) {
    if (n != null && typeof n != "function" && typeof n != "symbol" && typeof n != "boolean" && (l.type = n), t != null || a != null) {
      if (!(n !== "submit" && n !== "reset" || t != null)) {
        kn(l);
        return;
      }
      a = a != null ? "" + vt(a) : "", t = t != null ? "" + vt(t) : a, c || t === l.value || (l.value = t), l.defaultValue = t;
    }
    u = u ?? e, u = typeof u != "function" && typeof u != "symbol" && !!u, l.checked = c ? l.checked : !!u, l.defaultChecked = !!u, f != null && typeof f != "function" && typeof f != "symbol" && typeof f != "boolean" && (l.name = f), kn(l);
  }
  function In(l, t, a) {
    t === "number" && De(l.ownerDocument) === l || l.defaultValue === "" + a || (l.defaultValue = "" + a);
  }
  function Ja(l, t, a, u) {
    if (l = l.options, t) {
      t = {};
      for (var e = 0; e < a.length; e++)
        t["$" + a[e]] = !0;
      for (a = 0; a < l.length; a++)
        e = t.hasOwnProperty("$" + l[a].value), l[a].selected !== e && (l[a].selected = e), e && u && (l[a].defaultSelected = !0);
    } else {
      for (a = "" + vt(a), t = null, e = 0; e < l.length; e++) {
        if (l[e].value === a) {
          l[e].selected = !0, u && (l[e].defaultSelected = !0);
          return;
        }
        t !== null || l[e].disabled || (t = l[e]);
      }
      t !== null && (t.selected = !0);
    }
  }
  function pi(l, t, a) {
    if (t != null && (t = "" + vt(t), t !== l.value && (l.value = t), a == null)) {
      l.defaultValue !== t && (l.defaultValue = t);
      return;
    }
    l.defaultValue = a != null ? "" + vt(a) : "";
  }
  function Ni(l, t, a, u) {
    if (t == null) {
      if (u != null) {
        if (a != null) throw Error(d(92));
        if (Tt(u)) {
          if (1 < u.length) throw Error(d(93));
          u = u[0];
        }
        a = u;
      }
      a == null && (a = ""), t = a;
    }
    a = vt(t), l.defaultValue = a, u = l.textContent, u === a && u !== "" && u !== null && (l.value = u), kn(l);
  }
  function wa(l, t) {
    if (t) {
      var a = l.firstChild;
      if (a && a === l.lastChild && a.nodeType === 3) {
        a.nodeValue = t;
        return;
      }
    }
    l.textContent = t;
  }
  var Qv = new Set(
    "animationIterationCount aspectRatio borderImageOutset borderImageSlice borderImageWidth boxFlex boxFlexGroup boxOrdinalGroup columnCount columns flex flexGrow flexPositive flexShrink flexNegative flexOrder gridArea gridRow gridRowEnd gridRowSpan gridRowStart gridColumn gridColumnEnd gridColumnSpan gridColumnStart fontWeight lineClamp lineHeight opacity order orphans scale tabSize widows zIndex zoom fillOpacity floodOpacity stopOpacity strokeDasharray strokeDashoffset strokeMiterlimit strokeOpacity strokeWidth MozAnimationIterationCount MozBoxFlex MozBoxFlexGroup MozLineClamp msAnimationIterationCount msFlex msZoom msFlexGrow msFlexNegative msFlexOrder msFlexPositive msFlexShrink msGridColumn msGridColumnSpan msGridRow msGridRowSpan WebkitAnimationIterationCount WebkitBoxFlex WebKitBoxFlexGroup WebkitBoxOrdinalGroup WebkitColumnCount WebkitColumns WebkitFlex WebkitFlexGrow WebkitFlexPositive WebkitFlexShrink WebkitLineClamp".split(
      " "
    )
  );
  function Hi(l, t, a) {
    var u = t.indexOf("--") === 0;
    a == null || typeof a == "boolean" || a === "" ? u ? l.setProperty(t, "") : t === "float" ? l.cssFloat = "" : l[t] = "" : u ? l.setProperty(t, a) : typeof a != "number" || a === 0 || Qv.has(t) ? t === "float" ? l.cssFloat = a : l[t] = ("" + a).trim() : l[t] = a + "px";
  }
  function Ri(l, t, a) {
    if (t != null && typeof t != "object")
      throw Error(d(62));
    if (l = l.style, a != null) {
      for (var u in a)
        !a.hasOwnProperty(u) || t != null && t.hasOwnProperty(u) || (u.indexOf("--") === 0 ? l.setProperty(u, "") : u === "float" ? l.cssFloat = "" : l[u] = "");
      for (var e in t)
        u = t[e], t.hasOwnProperty(e) && a[e] !== u && Hi(l, e, u);
    } else
      for (var n in t)
        t.hasOwnProperty(n) && Hi(l, n, t[n]);
  }
  function Pn(l) {
    if (l.indexOf("-") === -1) return !1;
    switch (l) {
      case "annotation-xml":
      case "color-profile":
      case "font-face":
      case "font-face-src":
      case "font-face-uri":
      case "font-face-format":
      case "font-face-name":
      case "missing-glyph":
        return !1;
      default:
        return !0;
    }
  }
  var jv = /* @__PURE__ */ new Map([
    ["acceptCharset", "accept-charset"],
    ["htmlFor", "for"],
    ["httpEquiv", "http-equiv"],
    ["crossOrigin", "crossorigin"],
    ["accentHeight", "accent-height"],
    ["alignmentBaseline", "alignment-baseline"],
    ["arabicForm", "arabic-form"],
    ["baselineShift", "baseline-shift"],
    ["capHeight", "cap-height"],
    ["clipPath", "clip-path"],
    ["clipRule", "clip-rule"],
    ["colorInterpolation", "color-interpolation"],
    ["colorInterpolationFilters", "color-interpolation-filters"],
    ["colorProfile", "color-profile"],
    ["colorRendering", "color-rendering"],
    ["dominantBaseline", "dominant-baseline"],
    ["enableBackground", "enable-background"],
    ["fillOpacity", "fill-opacity"],
    ["fillRule", "fill-rule"],
    ["floodColor", "flood-color"],
    ["floodOpacity", "flood-opacity"],
    ["fontFamily", "font-family"],
    ["fontSize", "font-size"],
    ["fontSizeAdjust", "font-size-adjust"],
    ["fontStretch", "font-stretch"],
    ["fontStyle", "font-style"],
    ["fontVariant", "font-variant"],
    ["fontWeight", "font-weight"],
    ["glyphName", "glyph-name"],
    ["glyphOrientationHorizontal", "glyph-orientation-horizontal"],
    ["glyphOrientationVertical", "glyph-orientation-vertical"],
    ["horizAdvX", "horiz-adv-x"],
    ["horizOriginX", "horiz-origin-x"],
    ["imageRendering", "image-rendering"],
    ["letterSpacing", "letter-spacing"],
    ["lightingColor", "lighting-color"],
    ["markerEnd", "marker-end"],
    ["markerMid", "marker-mid"],
    ["markerStart", "marker-start"],
    ["overlinePosition", "overline-position"],
    ["overlineThickness", "overline-thickness"],
    ["paintOrder", "paint-order"],
    ["panose-1", "panose-1"],
    ["pointerEvents", "pointer-events"],
    ["renderingIntent", "rendering-intent"],
    ["shapeRendering", "shape-rendering"],
    ["stopColor", "stop-color"],
    ["stopOpacity", "stop-opacity"],
    ["strikethroughPosition", "strikethrough-position"],
    ["strikethroughThickness", "strikethrough-thickness"],
    ["strokeDasharray", "stroke-dasharray"],
    ["strokeDashoffset", "stroke-dashoffset"],
    ["strokeLinecap", "stroke-linecap"],
    ["strokeLinejoin", "stroke-linejoin"],
    ["strokeMiterlimit", "stroke-miterlimit"],
    ["strokeOpacity", "stroke-opacity"],
    ["strokeWidth", "stroke-width"],
    ["textAnchor", "text-anchor"],
    ["textDecoration", "text-decoration"],
    ["textRendering", "text-rendering"],
    ["transformOrigin", "transform-origin"],
    ["underlinePosition", "underline-position"],
    ["underlineThickness", "underline-thickness"],
    ["unicodeBidi", "unicode-bidi"],
    ["unicodeRange", "unicode-range"],
    ["unitsPerEm", "units-per-em"],
    ["vAlphabetic", "v-alphabetic"],
    ["vHanging", "v-hanging"],
    ["vIdeographic", "v-ideographic"],
    ["vMathematical", "v-mathematical"],
    ["vectorEffect", "vector-effect"],
    ["vertAdvY", "vert-adv-y"],
    ["vertOriginX", "vert-origin-x"],
    ["vertOriginY", "vert-origin-y"],
    ["wordSpacing", "word-spacing"],
    ["writingMode", "writing-mode"],
    ["xmlnsXlink", "xmlns:xlink"],
    ["xHeight", "x-height"]
  ]), Zv = /^[\u0000-\u001F ]*j[\r\n\t]*a[\r\n\t]*v[\r\n\t]*a[\r\n\t]*s[\r\n\t]*c[\r\n\t]*r[\r\n\t]*i[\r\n\t]*p[\r\n\t]*t[\r\n\t]*:/i;
  function pe(l) {
    return Zv.test("" + l) ? "javascript:throw new Error('React has blocked a javascript: URL as a security precaution.')" : l;
  }
  function Ct() {
  }
  var lf = null;
  function tf(l) {
    return l = l.target || l.srcElement || window, l.correspondingUseElement && (l = l.correspondingUseElement), l.nodeType === 3 ? l.parentNode : l;
  }
  var Wa = null, $a = null;
  function Ci(l) {
    var t = Ka(l);
    if (t && (l = t.stateNode)) {
      var a = l[Jl] || null;
      l: switch (l = t.stateNode, t.type) {
        case "input":
          if (Fn(
            l,
            a.value,
            a.defaultValue,
            a.defaultValue,
            a.checked,
            a.defaultChecked,
            a.type,
            a.name
          ), t = a.name, a.type === "radio" && t != null) {
            for (a = l; a.parentNode; ) a = a.parentNode;
            for (a = a.querySelectorAll(
              'input[name="' + dt(
                "" + t
              ) + '"][type="radio"]'
            ), t = 0; t < a.length; t++) {
              var u = a[t];
              if (u !== l && u.form === l.form) {
                var e = u[Jl] || null;
                if (!e) throw Error(d(90));
                Fn(
                  u,
                  e.value,
                  e.defaultValue,
                  e.defaultValue,
                  e.checked,
                  e.defaultChecked,
                  e.type,
                  e.name
                );
              }
            }
            for (t = 0; t < a.length; t++)
              u = a[t], u.form === l.form && Ui(u);
          }
          break l;
        case "textarea":
          pi(l, a.value, a.defaultValue);
          break l;
        case "select":
          t = a.value, t != null && Ja(l, !!a.multiple, t, !1);
      }
    }
  }
  var af = !1;
  function qi(l, t, a) {
    if (af) return l(t, a);
    af = !0;
    try {
      var u = l(t);
      return u;
    } finally {
      if (af = !1, (Wa !== null || $a !== null) && (Sn(), Wa && (t = Wa, l = $a, $a = Wa = null, Ci(t), l)))
        for (t = 0; t < l.length; t++) Ci(l[t]);
    }
  }
  function Ru(l, t) {
    var a = l.stateNode;
    if (a === null) return null;
    var u = a[Jl] || null;
    if (u === null) return null;
    a = u[t];
    l: switch (t) {
      case "onClick":
      case "onClickCapture":
      case "onDoubleClick":
      case "onDoubleClickCapture":
      case "onMouseDown":
      case "onMouseDownCapture":
      case "onMouseMove":
      case "onMouseMoveCapture":
      case "onMouseUp":
      case "onMouseUpCapture":
      case "onMouseEnter":
        (u = !u.disabled) || (l = l.type, u = !(l === "button" || l === "input" || l === "select" || l === "textarea")), l = !u;
        break l;
      default:
        l = !1;
    }
    if (l) return null;
    if (a && typeof a != "function")
      throw Error(
        d(231, t, typeof a)
      );
    return a;
  }
  var qt = !(typeof window > "u" || typeof window.document > "u" || typeof window.document.createElement > "u"), uf = !1;
  if (qt)
    try {
      var Cu = {};
      Object.defineProperty(Cu, "passive", {
        get: function() {
          uf = !0;
        }
      }), window.addEventListener("test", Cu, Cu), window.removeEventListener("test", Cu, Cu);
    } catch {
      uf = !1;
    }
  var It = null, ef = null, Ne = null;
  function Bi() {
    if (Ne) return Ne;
    var l, t = ef, a = t.length, u, e = "value" in It ? It.value : It.textContent, n = e.length;
    for (l = 0; l < a && t[l] === e[l]; l++) ;
    var f = a - l;
    for (u = 1; u <= f && t[a - u] === e[n - u]; u++) ;
    return Ne = e.slice(l, 1 < u ? 1 - u : void 0);
  }
  function He(l) {
    var t = l.keyCode;
    return "charCode" in l ? (l = l.charCode, l === 0 && t === 13 && (l = 13)) : l = t, l === 10 && (l = 13), 32 <= l || l === 13 ? l : 0;
  }
  function Re() {
    return !0;
  }
  function Yi() {
    return !1;
  }
  function wl(l) {
    function t(a, u, e, n, f) {
      this._reactName = a, this._targetInst = e, this.type = u, this.nativeEvent = n, this.target = f, this.currentTarget = null;
      for (var c in l)
        l.hasOwnProperty(c) && (a = l[c], this[c] = a ? a(n) : n[c]);
      return this.isDefaultPrevented = (n.defaultPrevented != null ? n.defaultPrevented : n.returnValue === !1) ? Re : Yi, this.isPropagationStopped = Yi, this;
    }
    return H(t.prototype, {
      preventDefault: function() {
        this.defaultPrevented = !0;
        var a = this.nativeEvent;
        a && (a.preventDefault ? a.preventDefault() : typeof a.returnValue != "unknown" && (a.returnValue = !1), this.isDefaultPrevented = Re);
      },
      stopPropagation: function() {
        var a = this.nativeEvent;
        a && (a.stopPropagation ? a.stopPropagation() : typeof a.cancelBubble != "unknown" && (a.cancelBubble = !0), this.isPropagationStopped = Re);
      },
      persist: function() {
      },
      isPersistent: Re
    }), t;
  }
  var Oa = {
    eventPhase: 0,
    bubbles: 0,
    cancelable: 0,
    timeStamp: function(l) {
      return l.timeStamp || Date.now();
    },
    defaultPrevented: 0,
    isTrusted: 0
  }, Ce = wl(Oa), qu = H({}, Oa, { view: 0, detail: 0 }), Vv = wl(qu), nf, ff, Bu, qe = H({}, qu, {
    screenX: 0,
    screenY: 0,
    clientX: 0,
    clientY: 0,
    pageX: 0,
    pageY: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    getModifierState: sf,
    button: 0,
    buttons: 0,
    relatedTarget: function(l) {
      return l.relatedTarget === void 0 ? l.fromElement === l.srcElement ? l.toElement : l.fromElement : l.relatedTarget;
    },
    movementX: function(l) {
      return "movementX" in l ? l.movementX : (l !== Bu && (Bu && l.type === "mousemove" ? (nf = l.screenX - Bu.screenX, ff = l.screenY - Bu.screenY) : ff = nf = 0, Bu = l), nf);
    },
    movementY: function(l) {
      return "movementY" in l ? l.movementY : ff;
    }
  }), Gi = wl(qe), Kv = H({}, qe, { dataTransfer: 0 }), xv = wl(Kv), Lv = H({}, qu, { relatedTarget: 0 }), cf = wl(Lv), Jv = H({}, Oa, {
    animationName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), wv = wl(Jv), Wv = H({}, Oa, {
    clipboardData: function(l) {
      return "clipboardData" in l ? l.clipboardData : window.clipboardData;
    }
  }), $v = wl(Wv), kv = H({}, Oa, { data: 0 }), Xi = wl(kv), Fv = {
    Esc: "Escape",
    Spacebar: " ",
    Left: "ArrowLeft",
    Up: "ArrowUp",
    Right: "ArrowRight",
    Down: "ArrowDown",
    Del: "Delete",
    Win: "OS",
    Menu: "ContextMenu",
    Apps: "ContextMenu",
    Scroll: "ScrollLock",
    MozPrintableKey: "Unidentified"
  }, Iv = {
    8: "Backspace",
    9: "Tab",
    12: "Clear",
    13: "Enter",
    16: "Shift",
    17: "Control",
    18: "Alt",
    19: "Pause",
    20: "CapsLock",
    27: "Escape",
    32: " ",
    33: "PageUp",
    34: "PageDown",
    35: "End",
    36: "Home",
    37: "ArrowLeft",
    38: "ArrowUp",
    39: "ArrowRight",
    40: "ArrowDown",
    45: "Insert",
    46: "Delete",
    112: "F1",
    113: "F2",
    114: "F3",
    115: "F4",
    116: "F5",
    117: "F6",
    118: "F7",
    119: "F8",
    120: "F9",
    121: "F10",
    122: "F11",
    123: "F12",
    144: "NumLock",
    145: "ScrollLock",
    224: "Meta"
  }, Pv = {
    Alt: "altKey",
    Control: "ctrlKey",
    Meta: "metaKey",
    Shift: "shiftKey"
  };
  function ld(l) {
    var t = this.nativeEvent;
    return t.getModifierState ? t.getModifierState(l) : (l = Pv[l]) ? !!t[l] : !1;
  }
  function sf() {
    return ld;
  }
  var td = H({}, qu, {
    key: function(l) {
      if (l.key) {
        var t = Fv[l.key] || l.key;
        if (t !== "Unidentified") return t;
      }
      return l.type === "keypress" ? (l = He(l), l === 13 ? "Enter" : String.fromCharCode(l)) : l.type === "keydown" || l.type === "keyup" ? Iv[l.keyCode] || "Unidentified" : "";
    },
    code: 0,
    location: 0,
    ctrlKey: 0,
    shiftKey: 0,
    altKey: 0,
    metaKey: 0,
    repeat: 0,
    locale: 0,
    getModifierState: sf,
    charCode: function(l) {
      return l.type === "keypress" ? He(l) : 0;
    },
    keyCode: function(l) {
      return l.type === "keydown" || l.type === "keyup" ? l.keyCode : 0;
    },
    which: function(l) {
      return l.type === "keypress" ? He(l) : l.type === "keydown" || l.type === "keyup" ? l.keyCode : 0;
    }
  }), ad = wl(td), ud = H({}, qe, {
    pointerId: 0,
    width: 0,
    height: 0,
    pressure: 0,
    tangentialPressure: 0,
    tiltX: 0,
    tiltY: 0,
    twist: 0,
    pointerType: 0,
    isPrimary: 0
  }), Qi = wl(ud), ed = H({}, qu, {
    touches: 0,
    targetTouches: 0,
    changedTouches: 0,
    altKey: 0,
    metaKey: 0,
    ctrlKey: 0,
    shiftKey: 0,
    getModifierState: sf
  }), nd = wl(ed), fd = H({}, Oa, {
    propertyName: 0,
    elapsedTime: 0,
    pseudoElement: 0
  }), cd = wl(fd), id = H({}, qe, {
    deltaX: function(l) {
      return "deltaX" in l ? l.deltaX : "wheelDeltaX" in l ? -l.wheelDeltaX : 0;
    },
    deltaY: function(l) {
      return "deltaY" in l ? l.deltaY : "wheelDeltaY" in l ? -l.wheelDeltaY : "wheelDelta" in l ? -l.wheelDelta : 0;
    },
    deltaZ: 0,
    deltaMode: 0
  }), sd = wl(id), md = H({}, Oa, {
    newState: 0,
    oldState: 0
  }), vd = wl(md), dd = [9, 13, 27, 32], mf = qt && "CompositionEvent" in window, Yu = null;
  qt && "documentMode" in document && (Yu = document.documentMode);
  var yd = qt && "TextEvent" in window && !Yu, ji = qt && (!mf || Yu && 8 < Yu && 11 >= Yu), Zi = " ", Vi = !1;
  function Ki(l, t) {
    switch (l) {
      case "keyup":
        return dd.indexOf(t.keyCode) !== -1;
      case "keydown":
        return t.keyCode !== 229;
      case "keypress":
      case "mousedown":
      case "focusout":
        return !0;
      default:
        return !1;
    }
  }
  function xi(l) {
    return l = l.detail, typeof l == "object" && "data" in l ? l.data : null;
  }
  var ka = !1;
  function od(l, t) {
    switch (l) {
      case "compositionend":
        return xi(t);
      case "keypress":
        return t.which !== 32 ? null : (Vi = !0, Zi);
      case "textInput":
        return l = t.data, l === Zi && Vi ? null : l;
      default:
        return null;
    }
  }
  function hd(l, t) {
    if (ka)
      return l === "compositionend" || !mf && Ki(l, t) ? (l = Bi(), Ne = ef = It = null, ka = !1, l) : null;
    switch (l) {
      case "paste":
        return null;
      case "keypress":
        if (!(t.ctrlKey || t.altKey || t.metaKey) || t.ctrlKey && t.altKey) {
          if (t.char && 1 < t.char.length)
            return t.char;
          if (t.which) return String.fromCharCode(t.which);
        }
        return null;
      case "compositionend":
        return ji && t.locale !== "ko" ? null : t.data;
      default:
        return null;
    }
  }
  var gd = {
    color: !0,
    date: !0,
    datetime: !0,
    "datetime-local": !0,
    email: !0,
    month: !0,
    number: !0,
    password: !0,
    range: !0,
    search: !0,
    tel: !0,
    text: !0,
    time: !0,
    url: !0,
    week: !0
  };
  function Li(l) {
    var t = l && l.nodeName && l.nodeName.toLowerCase();
    return t === "input" ? !!gd[l.type] : t === "textarea";
  }
  function Ji(l, t, a, u) {
    Wa ? $a ? $a.push(u) : $a = [u] : Wa = u, t = _n(t, "onChange"), 0 < t.length && (a = new Ce(
      "onChange",
      "change",
      null,
      a,
      u
    ), l.push({ event: a, listeners: t }));
  }
  var Gu = null, Xu = null;
  function Sd(l) {
    Dm(l, 0);
  }
  function Be(l) {
    var t = Hu(l);
    if (Ui(t)) return l;
  }
  function wi(l, t) {
    if (l === "change") return t;
  }
  var Wi = !1;
  if (qt) {
    var vf;
    if (qt) {
      var df = "oninput" in document;
      if (!df) {
        var $i = document.createElement("div");
        $i.setAttribute("oninput", "return;"), df = typeof $i.oninput == "function";
      }
      vf = df;
    } else vf = !1;
    Wi = vf && (!document.documentMode || 9 < document.documentMode);
  }
  function ki() {
    Gu && (Gu.detachEvent("onpropertychange", Fi), Xu = Gu = null);
  }
  function Fi(l) {
    if (l.propertyName === "value" && Be(Xu)) {
      var t = [];
      Ji(
        t,
        Xu,
        l,
        tf(l)
      ), qi(Sd, t);
    }
  }
  function bd(l, t, a) {
    l === "focusin" ? (ki(), Gu = t, Xu = a, Gu.attachEvent("onpropertychange", Fi)) : l === "focusout" && ki();
  }
  function rd(l) {
    if (l === "selectionchange" || l === "keyup" || l === "keydown")
      return Be(Xu);
  }
  function Ed(l, t) {
    if (l === "click") return Be(t);
  }
  function zd(l, t) {
    if (l === "input" || l === "change")
      return Be(t);
  }
  function Td(l, t) {
    return l === t && (l !== 0 || 1 / l === 1 / t) || l !== l && t !== t;
  }
  var ut = typeof Object.is == "function" ? Object.is : Td;
  function Qu(l, t) {
    if (ut(l, t)) return !0;
    if (typeof l != "object" || l === null || typeof t != "object" || t === null)
      return !1;
    var a = Object.keys(l), u = Object.keys(t);
    if (a.length !== u.length) return !1;
    for (u = 0; u < a.length; u++) {
      var e = a[u];
      if (!Vn.call(t, e) || !ut(l[e], t[e]))
        return !1;
    }
    return !0;
  }
  function Ii(l) {
    for (; l && l.firstChild; ) l = l.firstChild;
    return l;
  }
  function Pi(l, t) {
    var a = Ii(l);
    l = 0;
    for (var u; a; ) {
      if (a.nodeType === 3) {
        if (u = l + a.textContent.length, l <= t && u >= t)
          return { node: a, offset: t - l };
        l = u;
      }
      l: {
        for (; a; ) {
          if (a.nextSibling) {
            a = a.nextSibling;
            break l;
          }
          a = a.parentNode;
        }
        a = void 0;
      }
      a = Ii(a);
    }
  }
  function ls(l, t) {
    return l && t ? l === t ? !0 : l && l.nodeType === 3 ? !1 : t && t.nodeType === 3 ? ls(l, t.parentNode) : "contains" in l ? l.contains(t) : l.compareDocumentPosition ? !!(l.compareDocumentPosition(t) & 16) : !1 : !1;
  }
  function ts(l) {
    l = l != null && l.ownerDocument != null && l.ownerDocument.defaultView != null ? l.ownerDocument.defaultView : window;
    for (var t = De(l.document); t instanceof l.HTMLIFrameElement; ) {
      try {
        var a = typeof t.contentWindow.location.href == "string";
      } catch {
        a = !1;
      }
      if (a) l = t.contentWindow;
      else break;
      t = De(l.document);
    }
    return t;
  }
  function yf(l) {
    var t = l && l.nodeName && l.nodeName.toLowerCase();
    return t && (t === "input" && (l.type === "text" || l.type === "search" || l.type === "tel" || l.type === "url" || l.type === "password") || t === "textarea" || l.contentEditable === "true");
  }
  var Ad = qt && "documentMode" in document && 11 >= document.documentMode, Fa = null, of = null, ju = null, hf = !1;
  function as(l, t, a) {
    var u = a.window === a ? a.document : a.nodeType === 9 ? a : a.ownerDocument;
    hf || Fa == null || Fa !== De(u) || (u = Fa, "selectionStart" in u && yf(u) ? u = { start: u.selectionStart, end: u.selectionEnd } : (u = (u.ownerDocument && u.ownerDocument.defaultView || window).getSelection(), u = {
      anchorNode: u.anchorNode,
      anchorOffset: u.anchorOffset,
      focusNode: u.focusNode,
      focusOffset: u.focusOffset
    }), ju && Qu(ju, u) || (ju = u, u = _n(of, "onSelect"), 0 < u.length && (t = new Ce(
      "onSelect",
      "select",
      null,
      t,
      a
    ), l.push({ event: t, listeners: u }), t.target = Fa)));
  }
  function Ma(l, t) {
    var a = {};
    return a[l.toLowerCase()] = t.toLowerCase(), a["Webkit" + l] = "webkit" + t, a["Moz" + l] = "moz" + t, a;
  }
  var Ia = {
    animationend: Ma("Animation", "AnimationEnd"),
    animationiteration: Ma("Animation", "AnimationIteration"),
    animationstart: Ma("Animation", "AnimationStart"),
    transitionrun: Ma("Transition", "TransitionRun"),
    transitionstart: Ma("Transition", "TransitionStart"),
    transitioncancel: Ma("Transition", "TransitionCancel"),
    transitionend: Ma("Transition", "TransitionEnd")
  }, gf = {}, us = {};
  qt && (us = document.createElement("div").style, "AnimationEvent" in window || (delete Ia.animationend.animation, delete Ia.animationiteration.animation, delete Ia.animationstart.animation), "TransitionEvent" in window || delete Ia.transitionend.transition);
  function Ua(l) {
    if (gf[l]) return gf[l];
    if (!Ia[l]) return l;
    var t = Ia[l], a;
    for (a in t)
      if (t.hasOwnProperty(a) && a in us)
        return gf[l] = t[a];
    return l;
  }
  var es = Ua("animationend"), ns = Ua("animationiteration"), fs = Ua("animationstart"), _d = Ua("transitionrun"), Od = Ua("transitionstart"), Md = Ua("transitioncancel"), cs = Ua("transitionend"), is = /* @__PURE__ */ new Map(), Sf = "abort auxClick beforeToggle cancel canPlay canPlayThrough click close contextMenu copy cut drag dragEnd dragEnter dragExit dragLeave dragOver dragStart drop durationChange emptied encrypted ended error gotPointerCapture input invalid keyDown keyPress keyUp load loadedData loadedMetadata loadStart lostPointerCapture mouseDown mouseMove mouseOut mouseOver mouseUp paste pause play playing pointerCancel pointerDown pointerMove pointerOut pointerOver pointerUp progress rateChange reset resize seeked seeking stalled submit suspend timeUpdate touchCancel touchEnd touchStart volumeChange scroll toggle touchMove waiting wheel".split(
    " "
  );
  Sf.push("scrollEnd");
  function At(l, t) {
    is.set(l, t), _a(t, [l]);
  }
  var Ye = typeof reportError == "function" ? reportError : function(l) {
    if (typeof window == "object" && typeof window.ErrorEvent == "function") {
      var t = new window.ErrorEvent("error", {
        bubbles: !0,
        cancelable: !0,
        message: typeof l == "object" && l !== null && typeof l.message == "string" ? String(l.message) : String(l),
        error: l
      });
      if (!window.dispatchEvent(t)) return;
    } else if (typeof process == "object" && typeof process.emit == "function") {
      process.emit("uncaughtException", l);
      return;
    }
    console.error(l);
  }, yt = [], Pa = 0, bf = 0;
  function Ge() {
    for (var l = Pa, t = bf = Pa = 0; t < l; ) {
      var a = yt[t];
      yt[t++] = null;
      var u = yt[t];
      yt[t++] = null;
      var e = yt[t];
      yt[t++] = null;
      var n = yt[t];
      if (yt[t++] = null, u !== null && e !== null) {
        var f = u.pending;
        f === null ? e.next = e : (e.next = f.next, f.next = e), u.pending = e;
      }
      n !== 0 && ss(a, e, n);
    }
  }
  function Xe(l, t, a, u) {
    yt[Pa++] = l, yt[Pa++] = t, yt[Pa++] = a, yt[Pa++] = u, bf |= u, l.lanes |= u, l = l.alternate, l !== null && (l.lanes |= u);
  }
  function rf(l, t, a, u) {
    return Xe(l, t, a, u), Qe(l);
  }
  function Da(l, t) {
    return Xe(l, null, null, t), Qe(l);
  }
  function ss(l, t, a) {
    l.lanes |= a;
    var u = l.alternate;
    u !== null && (u.lanes |= a);
    for (var e = !1, n = l.return; n !== null; )
      n.childLanes |= a, u = n.alternate, u !== null && (u.childLanes |= a), n.tag === 22 && (l = n.stateNode, l === null || l._visibility & 1 || (e = !0)), l = n, n = n.return;
    return l.tag === 3 ? (n = l.stateNode, e && t !== null && (e = 31 - at(a), l = n.hiddenUpdates, u = l[e], u === null ? l[e] = [t] : u.push(t), t.lane = a | 536870912), n) : null;
  }
  function Qe(l) {
    if (50 < ie)
      throw ie = 0, Dc = null, Error(d(185));
    for (var t = l.return; t !== null; )
      l = t, t = l.return;
    return l.tag === 3 ? l.stateNode : null;
  }
  var lu = {};
  function Ud(l, t, a, u) {
    this.tag = l, this.key = a, this.sibling = this.child = this.return = this.stateNode = this.type = this.elementType = null, this.index = 0, this.refCleanup = this.ref = null, this.pendingProps = t, this.dependencies = this.memoizedState = this.updateQueue = this.memoizedProps = null, this.mode = u, this.subtreeFlags = this.flags = 0, this.deletions = null, this.childLanes = this.lanes = 0, this.alternate = null;
  }
  function et(l, t, a, u) {
    return new Ud(l, t, a, u);
  }
  function Ef(l) {
    return l = l.prototype, !(!l || !l.isReactComponent);
  }
  function Bt(l, t) {
    var a = l.alternate;
    return a === null ? (a = et(
      l.tag,
      t,
      l.key,
      l.mode
    ), a.elementType = l.elementType, a.type = l.type, a.stateNode = l.stateNode, a.alternate = l, l.alternate = a) : (a.pendingProps = t, a.type = l.type, a.flags = 0, a.subtreeFlags = 0, a.deletions = null), a.flags = l.flags & 65011712, a.childLanes = l.childLanes, a.lanes = l.lanes, a.child = l.child, a.memoizedProps = l.memoizedProps, a.memoizedState = l.memoizedState, a.updateQueue = l.updateQueue, t = l.dependencies, a.dependencies = t === null ? null : { lanes: t.lanes, firstContext: t.firstContext }, a.sibling = l.sibling, a.index = l.index, a.ref = l.ref, a.refCleanup = l.refCleanup, a;
  }
  function ms(l, t) {
    l.flags &= 65011714;
    var a = l.alternate;
    return a === null ? (l.childLanes = 0, l.lanes = t, l.child = null, l.subtreeFlags = 0, l.memoizedProps = null, l.memoizedState = null, l.updateQueue = null, l.dependencies = null, l.stateNode = null) : (l.childLanes = a.childLanes, l.lanes = a.lanes, l.child = a.child, l.subtreeFlags = 0, l.deletions = null, l.memoizedProps = a.memoizedProps, l.memoizedState = a.memoizedState, l.updateQueue = a.updateQueue, l.type = a.type, t = a.dependencies, l.dependencies = t === null ? null : {
      lanes: t.lanes,
      firstContext: t.firstContext
    }), l;
  }
  function je(l, t, a, u, e, n) {
    var f = 0;
    if (u = l, typeof l == "function") Ef(l) && (f = 1);
    else if (typeof l == "string")
      f = Ry(
        l,
        a,
        N.current
      ) ? 26 : l === "html" || l === "head" || l === "body" ? 27 : 5;
    else
      l: switch (l) {
        case bl:
          return l = et(31, a, t, e), l.elementType = bl, l.lanes = n, l;
        case Sl:
          return pa(a.children, e, n, t);
        case zt:
          f = 8, e |= 24;
          break;
        case Vl:
          return l = et(12, a, t, e | 2), l.elementType = Vl, l.lanes = n, l;
        case mt:
          return l = et(13, a, t, e), l.elementType = mt, l.lanes = n, l;
        case Cl:
          return l = et(19, a, t, e), l.elementType = Cl, l.lanes = n, l;
        default:
          if (typeof l == "object" && l !== null)
            switch (l.$$typeof) {
              case pl:
                f = 10;
                break l;
              case Mt:
                f = 9;
                break l;
              case Ll:
                f = 11;
                break l;
              case b:
                f = 14;
                break l;
              case Z:
                f = 16, u = null;
                break l;
            }
          f = 29, a = Error(
            d(130, l === null ? "null" : typeof l, "")
          ), u = null;
      }
    return t = et(f, a, t, e), t.elementType = l, t.type = u, t.lanes = n, t;
  }
  function pa(l, t, a, u) {
    return l = et(7, l, u, t), l.lanes = a, l;
  }
  function zf(l, t, a) {
    return l = et(6, l, null, t), l.lanes = a, l;
  }
  function vs(l) {
    var t = et(18, null, null, 0);
    return t.stateNode = l, t;
  }
  function Tf(l, t, a) {
    return t = et(
      4,
      l.children !== null ? l.children : [],
      l.key,
      t
    ), t.lanes = a, t.stateNode = {
      containerInfo: l.containerInfo,
      pendingChildren: null,
      implementation: l.implementation
    }, t;
  }
  var ds = /* @__PURE__ */ new WeakMap();
  function ot(l, t) {
    if (typeof l == "object" && l !== null) {
      var a = ds.get(l);
      return a !== void 0 ? a : (t = {
        value: l,
        source: t,
        stack: vi(t)
      }, ds.set(l, t), t);
    }
    return {
      value: l,
      source: t,
      stack: vi(t)
    };
  }
  var tu = [], au = 0, Ze = null, Zu = 0, ht = [], gt = 0, Pt = null, Ut = 1, Dt = "";
  function Yt(l, t) {
    tu[au++] = Zu, tu[au++] = Ze, Ze = l, Zu = t;
  }
  function ys(l, t, a) {
    ht[gt++] = Ut, ht[gt++] = Dt, ht[gt++] = Pt, Pt = l;
    var u = Ut;
    l = Dt;
    var e = 32 - at(u) - 1;
    u &= ~(1 << e), a += 1;
    var n = 32 - at(t) + e;
    if (30 < n) {
      var f = e - e % 5;
      n = (u & (1 << f) - 1).toString(32), u >>= f, e -= f, Ut = 1 << 32 - at(t) + e | a << e | u, Dt = n + l;
    } else
      Ut = 1 << n | a << e | u, Dt = l;
  }
  function Af(l) {
    l.return !== null && (Yt(l, 1), ys(l, 1, 0));
  }
  function _f(l) {
    for (; l === Ze; )
      Ze = tu[--au], tu[au] = null, Zu = tu[--au], tu[au] = null;
    for (; l === Pt; )
      Pt = ht[--gt], ht[gt] = null, Dt = ht[--gt], ht[gt] = null, Ut = ht[--gt], ht[gt] = null;
  }
  function os(l, t) {
    ht[gt++] = Ut, ht[gt++] = Dt, ht[gt++] = Pt, Ut = t.id, Dt = t.overflow, Pt = l;
  }
  var Bl = null, ml = null, w = !1, la = null, St = !1, Of = Error(d(519));
  function ta(l) {
    var t = Error(
      d(
        418,
        1 < arguments.length && arguments[1] !== void 0 && arguments[1] ? "text" : "HTML",
        ""
      )
    );
    throw Vu(ot(t, l)), Of;
  }
  function hs(l) {
    var t = l.stateNode, a = l.type, u = l.memoizedProps;
    switch (t[ql] = l, t[Jl] = u, a) {
      case "dialog":
        x("cancel", t), x("close", t);
        break;
      case "iframe":
      case "object":
      case "embed":
        x("load", t);
        break;
      case "video":
      case "audio":
        for (a = 0; a < me.length; a++)
          x(me[a], t);
        break;
      case "source":
        x("error", t);
        break;
      case "img":
      case "image":
      case "link":
        x("error", t), x("load", t);
        break;
      case "details":
        x("toggle", t);
        break;
      case "input":
        x("invalid", t), Di(
          t,
          u.value,
          u.defaultValue,
          u.checked,
          u.defaultChecked,
          u.type,
          u.name,
          !0
        );
        break;
      case "select":
        x("invalid", t);
        break;
      case "textarea":
        x("invalid", t), Ni(t, u.value, u.defaultValue, u.children);
    }
    a = u.children, typeof a != "string" && typeof a != "number" && typeof a != "bigint" || t.textContent === "" + a || u.suppressHydrationWarning === !0 || Rm(t.textContent, a) ? (u.popover != null && (x("beforetoggle", t), x("toggle", t)), u.onScroll != null && x("scroll", t), u.onScrollEnd != null && x("scrollend", t), u.onClick != null && (t.onclick = Ct), t = !0) : t = !1, t || ta(l, !0);
  }
  function gs(l) {
    for (Bl = l.return; Bl; )
      switch (Bl.tag) {
        case 5:
        case 31:
        case 13:
          St = !1;
          return;
        case 27:
        case 3:
          St = !0;
          return;
        default:
          Bl = Bl.return;
      }
  }
  function uu(l) {
    if (l !== Bl) return !1;
    if (!w) return gs(l), w = !0, !1;
    var t = l.tag, a;
    if ((a = t !== 3 && t !== 27) && ((a = t === 5) && (a = l.type, a = !(a !== "form" && a !== "button") || Kc(l.type, l.memoizedProps)), a = !a), a && ml && ta(l), gs(l), t === 13) {
      if (l = l.memoizedState, l = l !== null ? l.dehydrated : null, !l) throw Error(d(317));
      ml = Zm(l);
    } else if (t === 31) {
      if (l = l.memoizedState, l = l !== null ? l.dehydrated : null, !l) throw Error(d(317));
      ml = Zm(l);
    } else
      t === 27 ? (t = ml, ha(l.type) ? (l = Wc, Wc = null, ml = l) : ml = t) : ml = Bl ? rt(l.stateNode.nextSibling) : null;
    return !0;
  }
  function Na() {
    ml = Bl = null, w = !1;
  }
  function Mf() {
    var l = la;
    return l !== null && (Fl === null ? Fl = l : Fl.push.apply(
      Fl,
      l
    ), la = null), l;
  }
  function Vu(l) {
    la === null ? la = [l] : la.push(l);
  }
  var Uf = m(null), Ha = null, Gt = null;
  function aa(l, t, a) {
    U(Uf, t._currentValue), t._currentValue = a;
  }
  function Xt(l) {
    l._currentValue = Uf.current, T(Uf);
  }
  function Df(l, t, a) {
    for (; l !== null; ) {
      var u = l.alternate;
      if ((l.childLanes & t) !== t ? (l.childLanes |= t, u !== null && (u.childLanes |= t)) : u !== null && (u.childLanes & t) !== t && (u.childLanes |= t), l === a) break;
      l = l.return;
    }
  }
  function pf(l, t, a, u) {
    var e = l.child;
    for (e !== null && (e.return = l); e !== null; ) {
      var n = e.dependencies;
      if (n !== null) {
        var f = e.child;
        n = n.firstContext;
        l: for (; n !== null; ) {
          var c = n;
          n = e;
          for (var i = 0; i < t.length; i++)
            if (c.context === t[i]) {
              n.lanes |= a, c = n.alternate, c !== null && (c.lanes |= a), Df(
                n.return,
                a,
                l
              ), u || (f = null);
              break l;
            }
          n = c.next;
        }
      } else if (e.tag === 18) {
        if (f = e.return, f === null) throw Error(d(341));
        f.lanes |= a, n = f.alternate, n !== null && (n.lanes |= a), Df(f, a, l), f = null;
      } else f = e.child;
      if (f !== null) f.return = e;
      else
        for (f = e; f !== null; ) {
          if (f === l) {
            f = null;
            break;
          }
          if (e = f.sibling, e !== null) {
            e.return = f.return, f = e;
            break;
          }
          f = f.return;
        }
      e = f;
    }
  }
  function eu(l, t, a, u) {
    l = null;
    for (var e = t, n = !1; e !== null; ) {
      if (!n) {
        if ((e.flags & 524288) !== 0) n = !0;
        else if ((e.flags & 262144) !== 0) break;
      }
      if (e.tag === 10) {
        var f = e.alternate;
        if (f === null) throw Error(d(387));
        if (f = f.memoizedProps, f !== null) {
          var c = e.type;
          ut(e.pendingProps.value, f.value) || (l !== null ? l.push(c) : l = [c]);
        }
      } else if (e === P.current) {
        if (f = e.alternate, f === null) throw Error(d(387));
        f.memoizedState.memoizedState !== e.memoizedState.memoizedState && (l !== null ? l.push(he) : l = [he]);
      }
      e = e.return;
    }
    l !== null && pf(
      t,
      l,
      a,
      u
    ), t.flags |= 262144;
  }
  function Ve(l) {
    for (l = l.firstContext; l !== null; ) {
      if (!ut(
        l.context._currentValue,
        l.memoizedValue
      ))
        return !0;
      l = l.next;
    }
    return !1;
  }
  function Ra(l) {
    Ha = l, Gt = null, l = l.dependencies, l !== null && (l.firstContext = null);
  }
  function Yl(l) {
    return Ss(Ha, l);
  }
  function Ke(l, t) {
    return Ha === null && Ra(l), Ss(l, t);
  }
  function Ss(l, t) {
    var a = t._currentValue;
    if (t = { context: t, memoizedValue: a, next: null }, Gt === null) {
      if (l === null) throw Error(d(308));
      Gt = t, l.dependencies = { lanes: 0, firstContext: t }, l.flags |= 524288;
    } else Gt = Gt.next = t;
    return a;
  }
  var Dd = typeof AbortController < "u" ? AbortController : function() {
    var l = [], t = this.signal = {
      aborted: !1,
      addEventListener: function(a, u) {
        l.push(u);
      }
    };
    this.abort = function() {
      t.aborted = !0, l.forEach(function(a) {
        return a();
      });
    };
  }, pd = _.unstable_scheduleCallback, Nd = _.unstable_NormalPriority, Tl = {
    $$typeof: pl,
    Consumer: null,
    Provider: null,
    _currentValue: null,
    _currentValue2: null,
    _threadCount: 0
  };
  function Nf() {
    return {
      controller: new Dd(),
      data: /* @__PURE__ */ new Map(),
      refCount: 0
    };
  }
  function Ku(l) {
    l.refCount--, l.refCount === 0 && pd(Nd, function() {
      l.controller.abort();
    });
  }
  var xu = null, Hf = 0, nu = 0, fu = null;
  function Hd(l, t) {
    if (xu === null) {
      var a = xu = [];
      Hf = 0, nu = qc(), fu = {
        status: "pending",
        value: void 0,
        then: function(u) {
          a.push(u);
        }
      };
    }
    return Hf++, t.then(bs, bs), t;
  }
  function bs() {
    if (--Hf === 0 && xu !== null) {
      fu !== null && (fu.status = "fulfilled");
      var l = xu;
      xu = null, nu = 0, fu = null;
      for (var t = 0; t < l.length; t++) (0, l[t])();
    }
  }
  function Rd(l, t) {
    var a = [], u = {
      status: "pending",
      value: null,
      reason: null,
      then: function(e) {
        a.push(e);
      }
    };
    return l.then(
      function() {
        u.status = "fulfilled", u.value = t;
        for (var e = 0; e < a.length; e++) (0, a[e])(t);
      },
      function(e) {
        for (u.status = "rejected", u.reason = e, e = 0; e < a.length; e++)
          (0, a[e])(void 0);
      }
    ), u;
  }
  var rs = r.S;
  r.S = function(l, t) {
    am = lt(), typeof t == "object" && t !== null && typeof t.then == "function" && Hd(l, t), rs !== null && rs(l, t);
  };
  var Ca = m(null);
  function Rf() {
    var l = Ca.current;
    return l !== null ? l : cl.pooledCache;
  }
  function xe(l, t) {
    t === null ? U(Ca, Ca.current) : U(Ca, t.pool);
  }
  function Es() {
    var l = Rf();
    return l === null ? null : { parent: Tl._currentValue, pool: l };
  }
  var cu = Error(d(460)), Cf = Error(d(474)), Le = Error(d(542)), Je = { then: function() {
  } };
  function zs(l) {
    return l = l.status, l === "fulfilled" || l === "rejected";
  }
  function Ts(l, t, a) {
    switch (a = l[a], a === void 0 ? l.push(t) : a !== t && (t.then(Ct, Ct), t = a), t.status) {
      case "fulfilled":
        return t.value;
      case "rejected":
        throw l = t.reason, _s(l), l;
      default:
        if (typeof t.status == "string") t.then(Ct, Ct);
        else {
          if (l = cl, l !== null && 100 < l.shellSuspendCounter)
            throw Error(d(482));
          l = t, l.status = "pending", l.then(
            function(u) {
              if (t.status === "pending") {
                var e = t;
                e.status = "fulfilled", e.value = u;
              }
            },
            function(u) {
              if (t.status === "pending") {
                var e = t;
                e.status = "rejected", e.reason = u;
              }
            }
          );
        }
        switch (t.status) {
          case "fulfilled":
            return t.value;
          case "rejected":
            throw l = t.reason, _s(l), l;
        }
        throw Ba = t, cu;
    }
  }
  function qa(l) {
    try {
      var t = l._init;
      return t(l._payload);
    } catch (a) {
      throw a !== null && typeof a == "object" && typeof a.then == "function" ? (Ba = a, cu) : a;
    }
  }
  var Ba = null;
  function As() {
    if (Ba === null) throw Error(d(459));
    var l = Ba;
    return Ba = null, l;
  }
  function _s(l) {
    if (l === cu || l === Le)
      throw Error(d(483));
  }
  var iu = null, Lu = 0;
  function we(l) {
    var t = Lu;
    return Lu += 1, iu === null && (iu = []), Ts(iu, l, t);
  }
  function Ju(l, t) {
    t = t.props.ref, l.ref = t !== void 0 ? t : null;
  }
  function We(l, t) {
    throw t.$$typeof === F ? Error(d(525)) : (l = Object.prototype.toString.call(t), Error(
      d(
        31,
        l === "[object Object]" ? "object with keys {" + Object.keys(t).join(", ") + "}" : l
      )
    ));
  }
  function Os(l) {
    function t(v, s) {
      if (l) {
        var y = v.deletions;
        y === null ? (v.deletions = [s], v.flags |= 16) : y.push(s);
      }
    }
    function a(v, s) {
      if (!l) return null;
      for (; s !== null; )
        t(v, s), s = s.sibling;
      return null;
    }
    function u(v) {
      for (var s = /* @__PURE__ */ new Map(); v !== null; )
        v.key !== null ? s.set(v.key, v) : s.set(v.index, v), v = v.sibling;
      return s;
    }
    function e(v, s) {
      return v = Bt(v, s), v.index = 0, v.sibling = null, v;
    }
    function n(v, s, y) {
      return v.index = y, l ? (y = v.alternate, y !== null ? (y = y.index, y < s ? (v.flags |= 67108866, s) : y) : (v.flags |= 67108866, s)) : (v.flags |= 1048576, s);
    }
    function f(v) {
      return l && v.alternate === null && (v.flags |= 67108866), v;
    }
    function c(v, s, y, E) {
      return s === null || s.tag !== 6 ? (s = zf(y, v.mode, E), s.return = v, s) : (s = e(s, y), s.return = v, s);
    }
    function i(v, s, y, E) {
      var q = y.type;
      return q === Sl ? S(
        v,
        s,
        y.props.children,
        E,
        y.key
      ) : s !== null && (s.elementType === q || typeof q == "object" && q !== null && q.$$typeof === Z && qa(q) === s.type) ? (s = e(s, y.props), Ju(s, y), s.return = v, s) : (s = je(
        y.type,
        y.key,
        y.props,
        null,
        v.mode,
        E
      ), Ju(s, y), s.return = v, s);
    }
    function o(v, s, y, E) {
      return s === null || s.tag !== 4 || s.stateNode.containerInfo !== y.containerInfo || s.stateNode.implementation !== y.implementation ? (s = Tf(y, v.mode, E), s.return = v, s) : (s = e(s, y.children || []), s.return = v, s);
    }
    function S(v, s, y, E, q) {
      return s === null || s.tag !== 7 ? (s = pa(
        y,
        v.mode,
        E,
        q
      ), s.return = v, s) : (s = e(s, y), s.return = v, s);
    }
    function z(v, s, y) {
      if (typeof s == "string" && s !== "" || typeof s == "number" || typeof s == "bigint")
        return s = zf(
          "" + s,
          v.mode,
          y
        ), s.return = v, s;
      if (typeof s == "object" && s !== null) {
        switch (s.$$typeof) {
          case Zl:
            return y = je(
              s.type,
              s.key,
              s.props,
              null,
              v.mode,
              y
            ), Ju(y, s), y.return = v, y;
          case Ql:
            return s = Tf(
              s,
              v.mode,
              y
            ), s.return = v, s;
          case Z:
            return s = qa(s), z(v, s, y);
        }
        if (Tt(s) || yl(s))
          return s = pa(
            s,
            v.mode,
            y,
            null
          ), s.return = v, s;
        if (typeof s.then == "function")
          return z(v, we(s), y);
        if (s.$$typeof === pl)
          return z(
            v,
            Ke(v, s),
            y
          );
        We(v, s);
      }
      return null;
    }
    function h(v, s, y, E) {
      var q = s !== null ? s.key : null;
      if (typeof y == "string" && y !== "" || typeof y == "number" || typeof y == "bigint")
        return q !== null ? null : c(v, s, "" + y, E);
      if (typeof y == "object" && y !== null) {
        switch (y.$$typeof) {
          case Zl:
            return y.key === q ? i(v, s, y, E) : null;
          case Ql:
            return y.key === q ? o(v, s, y, E) : null;
          case Z:
            return y = qa(y), h(v, s, y, E);
        }
        if (Tt(y) || yl(y))
          return q !== null ? null : S(v, s, y, E, null);
        if (typeof y.then == "function")
          return h(
            v,
            s,
            we(y),
            E
          );
        if (y.$$typeof === pl)
          return h(
            v,
            s,
            Ke(v, y),
            E
          );
        We(v, y);
      }
      return null;
    }
    function g(v, s, y, E, q) {
      if (typeof E == "string" && E !== "" || typeof E == "number" || typeof E == "bigint")
        return v = v.get(y) || null, c(s, v, "" + E, q);
      if (typeof E == "object" && E !== null) {
        switch (E.$$typeof) {
          case Zl:
            return v = v.get(
              E.key === null ? y : E.key
            ) || null, i(s, v, E, q);
          case Ql:
            return v = v.get(
              E.key === null ? y : E.key
            ) || null, o(s, v, E, q);
          case Z:
            return E = qa(E), g(
              v,
              s,
              y,
              E,
              q
            );
        }
        if (Tt(E) || yl(E))
          return v = v.get(y) || null, S(s, v, E, q, null);
        if (typeof E.then == "function")
          return g(
            v,
            s,
            y,
            we(E),
            q
          );
        if (E.$$typeof === pl)
          return g(
            v,
            s,
            y,
            Ke(s, E),
            q
          );
        We(s, E);
      }
      return null;
    }
    function D(v, s, y, E) {
      for (var q = null, $ = null, R = s, j = s = 0, J = null; R !== null && j < y.length; j++) {
        R.index > j ? (J = R, R = null) : J = R.sibling;
        var k = h(
          v,
          R,
          y[j],
          E
        );
        if (k === null) {
          R === null && (R = J);
          break;
        }
        l && R && k.alternate === null && t(v, R), s = n(k, s, j), $ === null ? q = k : $.sibling = k, $ = k, R = J;
      }
      if (j === y.length)
        return a(v, R), w && Yt(v, j), q;
      if (R === null) {
        for (; j < y.length; j++)
          R = z(v, y[j], E), R !== null && (s = n(
            R,
            s,
            j
          ), $ === null ? q = R : $.sibling = R, $ = R);
        return w && Yt(v, j), q;
      }
      for (R = u(R); j < y.length; j++)
        J = g(
          R,
          v,
          j,
          y[j],
          E
        ), J !== null && (l && J.alternate !== null && R.delete(
          J.key === null ? j : J.key
        ), s = n(
          J,
          s,
          j
        ), $ === null ? q = J : $.sibling = J, $ = J);
      return l && R.forEach(function(Ea) {
        return t(v, Ea);
      }), w && Yt(v, j), q;
    }
    function B(v, s, y, E) {
      if (y == null) throw Error(d(151));
      for (var q = null, $ = null, R = s, j = s = 0, J = null, k = y.next(); R !== null && !k.done; j++, k = y.next()) {
        R.index > j ? (J = R, R = null) : J = R.sibling;
        var Ea = h(v, R, k.value, E);
        if (Ea === null) {
          R === null && (R = J);
          break;
        }
        l && R && Ea.alternate === null && t(v, R), s = n(Ea, s, j), $ === null ? q = Ea : $.sibling = Ea, $ = Ea, R = J;
      }
      if (k.done)
        return a(v, R), w && Yt(v, j), q;
      if (R === null) {
        for (; !k.done; j++, k = y.next())
          k = z(v, k.value, E), k !== null && (s = n(k, s, j), $ === null ? q = k : $.sibling = k, $ = k);
        return w && Yt(v, j), q;
      }
      for (R = u(R); !k.done; j++, k = y.next())
        k = g(R, v, j, k.value, E), k !== null && (l && k.alternate !== null && R.delete(k.key === null ? j : k.key), s = n(k, s, j), $ === null ? q = k : $.sibling = k, $ = k);
      return l && R.forEach(function(Ky) {
        return t(v, Ky);
      }), w && Yt(v, j), q;
    }
    function nl(v, s, y, E) {
      if (typeof y == "object" && y !== null && y.type === Sl && y.key === null && (y = y.props.children), typeof y == "object" && y !== null) {
        switch (y.$$typeof) {
          case Zl:
            l: {
              for (var q = y.key; s !== null; ) {
                if (s.key === q) {
                  if (q = y.type, q === Sl) {
                    if (s.tag === 7) {
                      a(
                        v,
                        s.sibling
                      ), E = e(
                        s,
                        y.props.children
                      ), E.return = v, v = E;
                      break l;
                    }
                  } else if (s.elementType === q || typeof q == "object" && q !== null && q.$$typeof === Z && qa(q) === s.type) {
                    a(
                      v,
                      s.sibling
                    ), E = e(s, y.props), Ju(E, y), E.return = v, v = E;
                    break l;
                  }
                  a(v, s);
                  break;
                } else t(v, s);
                s = s.sibling;
              }
              y.type === Sl ? (E = pa(
                y.props.children,
                v.mode,
                E,
                y.key
              ), E.return = v, v = E) : (E = je(
                y.type,
                y.key,
                y.props,
                null,
                v.mode,
                E
              ), Ju(E, y), E.return = v, v = E);
            }
            return f(v);
          case Ql:
            l: {
              for (q = y.key; s !== null; ) {
                if (s.key === q)
                  if (s.tag === 4 && s.stateNode.containerInfo === y.containerInfo && s.stateNode.implementation === y.implementation) {
                    a(
                      v,
                      s.sibling
                    ), E = e(s, y.children || []), E.return = v, v = E;
                    break l;
                  } else {
                    a(v, s);
                    break;
                  }
                else t(v, s);
                s = s.sibling;
              }
              E = Tf(y, v.mode, E), E.return = v, v = E;
            }
            return f(v);
          case Z:
            return y = qa(y), nl(
              v,
              s,
              y,
              E
            );
        }
        if (Tt(y))
          return D(
            v,
            s,
            y,
            E
          );
        if (yl(y)) {
          if (q = yl(y), typeof q != "function") throw Error(d(150));
          return y = q.call(y), B(
            v,
            s,
            y,
            E
          );
        }
        if (typeof y.then == "function")
          return nl(
            v,
            s,
            we(y),
            E
          );
        if (y.$$typeof === pl)
          return nl(
            v,
            s,
            Ke(v, y),
            E
          );
        We(v, y);
      }
      return typeof y == "string" && y !== "" || typeof y == "number" || typeof y == "bigint" ? (y = "" + y, s !== null && s.tag === 6 ? (a(v, s.sibling), E = e(s, y), E.return = v, v = E) : (a(v, s), E = zf(y, v.mode, E), E.return = v, v = E), f(v)) : a(v, s);
    }
    return function(v, s, y, E) {
      try {
        Lu = 0;
        var q = nl(
          v,
          s,
          y,
          E
        );
        return iu = null, q;
      } catch (R) {
        if (R === cu || R === Le) throw R;
        var $ = et(29, R, null, v.mode);
        return $.lanes = E, $.return = v, $;
      }
    };
  }
  var Ya = Os(!0), Ms = Os(!1), ua = !1;
  function qf(l) {
    l.updateQueue = {
      baseState: l.memoizedState,
      firstBaseUpdate: null,
      lastBaseUpdate: null,
      shared: { pending: null, lanes: 0, hiddenCallbacks: null },
      callbacks: null
    };
  }
  function Bf(l, t) {
    l = l.updateQueue, t.updateQueue === l && (t.updateQueue = {
      baseState: l.baseState,
      firstBaseUpdate: l.firstBaseUpdate,
      lastBaseUpdate: l.lastBaseUpdate,
      shared: l.shared,
      callbacks: null
    });
  }
  function ea(l) {
    return { lane: l, tag: 0, payload: null, callback: null, next: null };
  }
  function na(l, t, a) {
    var u = l.updateQueue;
    if (u === null) return null;
    if (u = u.shared, (I & 2) !== 0) {
      var e = u.pending;
      return e === null ? t.next = t : (t.next = e.next, e.next = t), u.pending = t, t = Qe(l), ss(l, null, a), t;
    }
    return Xe(l, u, t, a), Qe(l);
  }
  function wu(l, t, a) {
    if (t = t.updateQueue, t !== null && (t = t.shared, (a & 4194048) !== 0)) {
      var u = t.lanes;
      u &= l.pendingLanes, a |= u, t.lanes = a, Si(l, a);
    }
  }
  function Yf(l, t) {
    var a = l.updateQueue, u = l.alternate;
    if (u !== null && (u = u.updateQueue, a === u)) {
      var e = null, n = null;
      if (a = a.firstBaseUpdate, a !== null) {
        do {
          var f = {
            lane: a.lane,
            tag: a.tag,
            payload: a.payload,
            callback: null,
            next: null
          };
          n === null ? e = n = f : n = n.next = f, a = a.next;
        } while (a !== null);
        n === null ? e = n = t : n = n.next = t;
      } else e = n = t;
      a = {
        baseState: u.baseState,
        firstBaseUpdate: e,
        lastBaseUpdate: n,
        shared: u.shared,
        callbacks: u.callbacks
      }, l.updateQueue = a;
      return;
    }
    l = a.lastBaseUpdate, l === null ? a.firstBaseUpdate = t : l.next = t, a.lastBaseUpdate = t;
  }
  var Gf = !1;
  function Wu() {
    if (Gf) {
      var l = fu;
      if (l !== null) throw l;
    }
  }
  function $u(l, t, a, u) {
    Gf = !1;
    var e = l.updateQueue;
    ua = !1;
    var n = e.firstBaseUpdate, f = e.lastBaseUpdate, c = e.shared.pending;
    if (c !== null) {
      e.shared.pending = null;
      var i = c, o = i.next;
      i.next = null, f === null ? n = o : f.next = o, f = i;
      var S = l.alternate;
      S !== null && (S = S.updateQueue, c = S.lastBaseUpdate, c !== f && (c === null ? S.firstBaseUpdate = o : c.next = o, S.lastBaseUpdate = i));
    }
    if (n !== null) {
      var z = e.baseState;
      f = 0, S = o = i = null, c = n;
      do {
        var h = c.lane & -536870913, g = h !== c.lane;
        if (g ? (L & h) === h : (u & h) === h) {
          h !== 0 && h === nu && (Gf = !0), S !== null && (S = S.next = {
            lane: 0,
            tag: c.tag,
            payload: c.payload,
            callback: null,
            next: null
          });
          l: {
            var D = l, B = c;
            h = t;
            var nl = a;
            switch (B.tag) {
              case 1:
                if (D = B.payload, typeof D == "function") {
                  z = D.call(nl, z, h);
                  break l;
                }
                z = D;
                break l;
              case 3:
                D.flags = D.flags & -65537 | 128;
              case 0:
                if (D = B.payload, h = typeof D == "function" ? D.call(nl, z, h) : D, h == null) break l;
                z = H({}, z, h);
                break l;
              case 2:
                ua = !0;
            }
          }
          h = c.callback, h !== null && (l.flags |= 64, g && (l.flags |= 8192), g = e.callbacks, g === null ? e.callbacks = [h] : g.push(h));
        } else
          g = {
            lane: h,
            tag: c.tag,
            payload: c.payload,
            callback: c.callback,
            next: null
          }, S === null ? (o = S = g, i = z) : S = S.next = g, f |= h;
        if (c = c.next, c === null) {
          if (c = e.shared.pending, c === null)
            break;
          g = c, c = g.next, g.next = null, e.lastBaseUpdate = g, e.shared.pending = null;
        }
      } while (!0);
      S === null && (i = z), e.baseState = i, e.firstBaseUpdate = o, e.lastBaseUpdate = S, n === null && (e.shared.lanes = 0), ma |= f, l.lanes = f, l.memoizedState = z;
    }
  }
  function Us(l, t) {
    if (typeof l != "function")
      throw Error(d(191, l));
    l.call(t);
  }
  function Ds(l, t) {
    var a = l.callbacks;
    if (a !== null)
      for (l.callbacks = null, l = 0; l < a.length; l++)
        Us(a[l], t);
  }
  var su = m(null), $e = m(0);
  function ps(l, t) {
    l = wt, U($e, l), U(su, t), wt = l | t.baseLanes;
  }
  function Xf() {
    U($e, wt), U(su, su.current);
  }
  function Qf() {
    wt = $e.current, T(su), T($e);
  }
  var nt = m(null), bt = null;
  function fa(l) {
    var t = l.alternate;
    U(El, El.current & 1), U(nt, l), bt === null && (t === null || su.current !== null || t.memoizedState !== null) && (bt = l);
  }
  function jf(l) {
    U(El, El.current), U(nt, l), bt === null && (bt = l);
  }
  function Ns(l) {
    l.tag === 22 ? (U(El, El.current), U(nt, l), bt === null && (bt = l)) : ca();
  }
  function ca() {
    U(El, El.current), U(nt, nt.current);
  }
  function ft(l) {
    T(nt), bt === l && (bt = null), T(El);
  }
  var El = m(0);
  function ke(l) {
    for (var t = l; t !== null; ) {
      if (t.tag === 13) {
        var a = t.memoizedState;
        if (a !== null && (a = a.dehydrated, a === null || Jc(a) || wc(a)))
          return t;
      } else if (t.tag === 19 && (t.memoizedProps.revealOrder === "forwards" || t.memoizedProps.revealOrder === "backwards" || t.memoizedProps.revealOrder === "unstable_legacy-backwards" || t.memoizedProps.revealOrder === "together")) {
        if ((t.flags & 128) !== 0) return t;
      } else if (t.child !== null) {
        t.child.return = t, t = t.child;
        continue;
      }
      if (t === l) break;
      for (; t.sibling === null; ) {
        if (t.return === null || t.return === l) return null;
        t = t.return;
      }
      t.sibling.return = t.return, t = t.sibling;
    }
    return null;
  }
  var Qt = 0, Q = null, ul = null, Al = null, Fe = !1, mu = !1, Ga = !1, Ie = 0, ku = 0, vu = null, Cd = 0;
  function ol() {
    throw Error(d(321));
  }
  function Zf(l, t) {
    if (t === null) return !1;
    for (var a = 0; a < t.length && a < l.length; a++)
      if (!ut(l[a], t[a])) return !1;
    return !0;
  }
  function Vf(l, t, a, u, e, n) {
    return Qt = n, Q = t, t.memoizedState = null, t.updateQueue = null, t.lanes = 0, r.H = l === null || l.memoizedState === null ? y0 : uc, Ga = !1, n = a(u, e), Ga = !1, mu && (n = Rs(
      t,
      a,
      u,
      e
    )), Hs(l), n;
  }
  function Hs(l) {
    r.H = Pu;
    var t = ul !== null && ul.next !== null;
    if (Qt = 0, Al = ul = Q = null, Fe = !1, ku = 0, vu = null, t) throw Error(d(300));
    l === null || _l || (l = l.dependencies, l !== null && Ve(l) && (_l = !0));
  }
  function Rs(l, t, a, u) {
    Q = l;
    var e = 0;
    do {
      if (mu && (vu = null), ku = 0, mu = !1, 25 <= e) throw Error(d(301));
      if (e += 1, Al = ul = null, l.updateQueue != null) {
        var n = l.updateQueue;
        n.lastEffect = null, n.events = null, n.stores = null, n.memoCache != null && (n.memoCache.index = 0);
      }
      r.H = o0, n = t(a, u);
    } while (mu);
    return n;
  }
  function qd() {
    var l = r.H, t = l.useState()[0];
    return t = typeof t.then == "function" ? Fu(t) : t, l = l.useState()[0], (ul !== null ? ul.memoizedState : null) !== l && (Q.flags |= 1024), t;
  }
  function Kf() {
    var l = Ie !== 0;
    return Ie = 0, l;
  }
  function xf(l, t, a) {
    t.updateQueue = l.updateQueue, t.flags &= -2053, l.lanes &= ~a;
  }
  function Lf(l) {
    if (Fe) {
      for (l = l.memoizedState; l !== null; ) {
        var t = l.queue;
        t !== null && (t.pending = null), l = l.next;
      }
      Fe = !1;
    }
    Qt = 0, Al = ul = Q = null, mu = !1, ku = Ie = 0, vu = null;
  }
  function xl() {
    var l = {
      memoizedState: null,
      baseState: null,
      baseQueue: null,
      queue: null,
      next: null
    };
    return Al === null ? Q.memoizedState = Al = l : Al = Al.next = l, Al;
  }
  function zl() {
    if (ul === null) {
      var l = Q.alternate;
      l = l !== null ? l.memoizedState : null;
    } else l = ul.next;
    var t = Al === null ? Q.memoizedState : Al.next;
    if (t !== null)
      Al = t, ul = l;
    else {
      if (l === null)
        throw Q.alternate === null ? Error(d(467)) : Error(d(310));
      ul = l, l = {
        memoizedState: ul.memoizedState,
        baseState: ul.baseState,
        baseQueue: ul.baseQueue,
        queue: ul.queue,
        next: null
      }, Al === null ? Q.memoizedState = Al = l : Al = Al.next = l;
    }
    return Al;
  }
  function Pe() {
    return { lastEffect: null, events: null, stores: null, memoCache: null };
  }
  function Fu(l) {
    var t = ku;
    return ku += 1, vu === null && (vu = []), l = Ts(vu, l, t), t = Q, (Al === null ? t.memoizedState : Al.next) === null && (t = t.alternate, r.H = t === null || t.memoizedState === null ? y0 : uc), l;
  }
  function ln(l) {
    if (l !== null && typeof l == "object") {
      if (typeof l.then == "function") return Fu(l);
      if (l.$$typeof === pl) return Yl(l);
    }
    throw Error(d(438, String(l)));
  }
  function Jf(l) {
    var t = null, a = Q.updateQueue;
    if (a !== null && (t = a.memoCache), t == null) {
      var u = Q.alternate;
      u !== null && (u = u.updateQueue, u !== null && (u = u.memoCache, u != null && (t = {
        data: u.data.map(function(e) {
          return e.slice();
        }),
        index: 0
      })));
    }
    if (t == null && (t = { data: [], index: 0 }), a === null && (a = Pe(), Q.updateQueue = a), a.memoCache = t, a = t.data[t.index], a === void 0)
      for (a = t.data[t.index] = Array(l), u = 0; u < l; u++)
        a[u] = Pl;
    return t.index++, a;
  }
  function jt(l, t) {
    return typeof t == "function" ? t(l) : t;
  }
  function tn(l) {
    var t = zl();
    return wf(t, ul, l);
  }
  function wf(l, t, a) {
    var u = l.queue;
    if (u === null) throw Error(d(311));
    u.lastRenderedReducer = a;
    var e = l.baseQueue, n = u.pending;
    if (n !== null) {
      if (e !== null) {
        var f = e.next;
        e.next = n.next, n.next = f;
      }
      t.baseQueue = e = n, u.pending = null;
    }
    if (n = l.baseState, e === null) l.memoizedState = n;
    else {
      t = e.next;
      var c = f = null, i = null, o = t, S = !1;
      do {
        var z = o.lane & -536870913;
        if (z !== o.lane ? (L & z) === z : (Qt & z) === z) {
          var h = o.revertLane;
          if (h === 0)
            i !== null && (i = i.next = {
              lane: 0,
              revertLane: 0,
              gesture: null,
              action: o.action,
              hasEagerState: o.hasEagerState,
              eagerState: o.eagerState,
              next: null
            }), z === nu && (S = !0);
          else if ((Qt & h) === h) {
            o = o.next, h === nu && (S = !0);
            continue;
          } else
            z = {
              lane: 0,
              revertLane: o.revertLane,
              gesture: null,
              action: o.action,
              hasEagerState: o.hasEagerState,
              eagerState: o.eagerState,
              next: null
            }, i === null ? (c = i = z, f = n) : i = i.next = z, Q.lanes |= h, ma |= h;
          z = o.action, Ga && a(n, z), n = o.hasEagerState ? o.eagerState : a(n, z);
        } else
          h = {
            lane: z,
            revertLane: o.revertLane,
            gesture: o.gesture,
            action: o.action,
            hasEagerState: o.hasEagerState,
            eagerState: o.eagerState,
            next: null
          }, i === null ? (c = i = h, f = n) : i = i.next = h, Q.lanes |= z, ma |= z;
        o = o.next;
      } while (o !== null && o !== t);
      if (i === null ? f = n : i.next = c, !ut(n, l.memoizedState) && (_l = !0, S && (a = fu, a !== null)))
        throw a;
      l.memoizedState = n, l.baseState = f, l.baseQueue = i, u.lastRenderedState = n;
    }
    return e === null && (u.lanes = 0), [l.memoizedState, u.dispatch];
  }
  function Wf(l) {
    var t = zl(), a = t.queue;
    if (a === null) throw Error(d(311));
    a.lastRenderedReducer = l;
    var u = a.dispatch, e = a.pending, n = t.memoizedState;
    if (e !== null) {
      a.pending = null;
      var f = e = e.next;
      do
        n = l(n, f.action), f = f.next;
      while (f !== e);
      ut(n, t.memoizedState) || (_l = !0), t.memoizedState = n, t.baseQueue === null && (t.baseState = n), a.lastRenderedState = n;
    }
    return [n, u];
  }
  function Cs(l, t, a) {
    var u = Q, e = zl(), n = w;
    if (n) {
      if (a === void 0) throw Error(d(407));
      a = a();
    } else a = t();
    var f = !ut(
      (ul || e).memoizedState,
      a
    );
    if (f && (e.memoizedState = a, _l = !0), e = e.queue, Ff(Ys.bind(null, u, e, l), [
      l
    ]), e.getSnapshot !== t || f || Al !== null && Al.memoizedState.tag & 1) {
      if (u.flags |= 2048, du(
        9,
        { destroy: void 0 },
        Bs.bind(
          null,
          u,
          e,
          a,
          t
        ),
        null
      ), cl === null) throw Error(d(349));
      n || (Qt & 127) !== 0 || qs(u, t, a);
    }
    return a;
  }
  function qs(l, t, a) {
    l.flags |= 16384, l = { getSnapshot: t, value: a }, t = Q.updateQueue, t === null ? (t = Pe(), Q.updateQueue = t, t.stores = [l]) : (a = t.stores, a === null ? t.stores = [l] : a.push(l));
  }
  function Bs(l, t, a, u) {
    t.value = a, t.getSnapshot = u, Gs(t) && Xs(l);
  }
  function Ys(l, t, a) {
    return a(function() {
      Gs(t) && Xs(l);
    });
  }
  function Gs(l) {
    var t = l.getSnapshot;
    l = l.value;
    try {
      var a = t();
      return !ut(l, a);
    } catch {
      return !0;
    }
  }
  function Xs(l) {
    var t = Da(l, 2);
    t !== null && Il(t, l, 2);
  }
  function $f(l) {
    var t = xl();
    if (typeof l == "function") {
      var a = l;
      if (l = a(), Ga) {
        kt(!0);
        try {
          a();
        } finally {
          kt(!1);
        }
      }
    }
    return t.memoizedState = t.baseState = l, t.queue = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: jt,
      lastRenderedState: l
    }, t;
  }
  function Qs(l, t, a, u) {
    return l.baseState = a, wf(
      l,
      ul,
      typeof u == "function" ? u : jt
    );
  }
  function Bd(l, t, a, u, e) {
    if (en(l)) throw Error(d(485));
    if (l = t.action, l !== null) {
      var n = {
        payload: e,
        action: l,
        next: null,
        isTransition: !0,
        status: "pending",
        value: null,
        reason: null,
        listeners: [],
        then: function(f) {
          n.listeners.push(f);
        }
      };
      r.T !== null ? a(!0) : n.isTransition = !1, u(n), a = t.pending, a === null ? (n.next = t.pending = n, js(t, n)) : (n.next = a.next, t.pending = a.next = n);
    }
  }
  function js(l, t) {
    var a = t.action, u = t.payload, e = l.state;
    if (t.isTransition) {
      var n = r.T, f = {};
      r.T = f;
      try {
        var c = a(e, u), i = r.S;
        i !== null && i(f, c), Zs(l, t, c);
      } catch (o) {
        kf(l, t, o);
      } finally {
        n !== null && f.types !== null && (n.types = f.types), r.T = n;
      }
    } else
      try {
        n = a(e, u), Zs(l, t, n);
      } catch (o) {
        kf(l, t, o);
      }
  }
  function Zs(l, t, a) {
    a !== null && typeof a == "object" && typeof a.then == "function" ? a.then(
      function(u) {
        Vs(l, t, u);
      },
      function(u) {
        return kf(l, t, u);
      }
    ) : Vs(l, t, a);
  }
  function Vs(l, t, a) {
    t.status = "fulfilled", t.value = a, Ks(t), l.state = a, t = l.pending, t !== null && (a = t.next, a === t ? l.pending = null : (a = a.next, t.next = a, js(l, a)));
  }
  function kf(l, t, a) {
    var u = l.pending;
    if (l.pending = null, u !== null) {
      u = u.next;
      do
        t.status = "rejected", t.reason = a, Ks(t), t = t.next;
      while (t !== u);
    }
    l.action = null;
  }
  function Ks(l) {
    l = l.listeners;
    for (var t = 0; t < l.length; t++) (0, l[t])();
  }
  function xs(l, t) {
    return t;
  }
  function Ls(l, t) {
    if (w) {
      var a = cl.formState;
      if (a !== null) {
        l: {
          var u = Q;
          if (w) {
            if (ml) {
              t: {
                for (var e = ml, n = St; e.nodeType !== 8; ) {
                  if (!n) {
                    e = null;
                    break t;
                  }
                  if (e = rt(
                    e.nextSibling
                  ), e === null) {
                    e = null;
                    break t;
                  }
                }
                n = e.data, e = n === "F!" || n === "F" ? e : null;
              }
              if (e) {
                ml = rt(
                  e.nextSibling
                ), u = e.data === "F!";
                break l;
              }
            }
            ta(u);
          }
          u = !1;
        }
        u && (t = a[0]);
      }
    }
    return a = xl(), a.memoizedState = a.baseState = t, u = {
      pending: null,
      lanes: 0,
      dispatch: null,
      lastRenderedReducer: xs,
      lastRenderedState: t
    }, a.queue = u, a = m0.bind(
      null,
      Q,
      u
    ), u.dispatch = a, u = $f(!1), n = ac.bind(
      null,
      Q,
      !1,
      u.queue
    ), u = xl(), e = {
      state: t,
      dispatch: null,
      action: l,
      pending: null
    }, u.queue = e, a = Bd.bind(
      null,
      Q,
      e,
      n,
      a
    ), e.dispatch = a, u.memoizedState = l, [t, a, !1];
  }
  function Js(l) {
    var t = zl();
    return ws(t, ul, l);
  }
  function ws(l, t, a) {
    if (t = wf(
      l,
      t,
      xs
    )[0], l = tn(jt)[0], typeof t == "object" && t !== null && typeof t.then == "function")
      try {
        var u = Fu(t);
      } catch (f) {
        throw f === cu ? Le : f;
      }
    else u = t;
    t = zl();
    var e = t.queue, n = e.dispatch;
    return a !== t.memoizedState && (Q.flags |= 2048, du(
      9,
      { destroy: void 0 },
      Yd.bind(null, e, a),
      null
    )), [u, n, l];
  }
  function Yd(l, t) {
    l.action = t;
  }
  function Ws(l) {
    var t = zl(), a = ul;
    if (a !== null)
      return ws(t, a, l);
    zl(), t = t.memoizedState, a = zl();
    var u = a.queue.dispatch;
    return a.memoizedState = l, [t, u, !1];
  }
  function du(l, t, a, u) {
    return l = { tag: l, create: a, deps: u, inst: t, next: null }, t = Q.updateQueue, t === null && (t = Pe(), Q.updateQueue = t), a = t.lastEffect, a === null ? t.lastEffect = l.next = l : (u = a.next, a.next = l, l.next = u, t.lastEffect = l), l;
  }
  function $s() {
    return zl().memoizedState;
  }
  function an(l, t, a, u) {
    var e = xl();
    Q.flags |= l, e.memoizedState = du(
      1 | t,
      { destroy: void 0 },
      a,
      u === void 0 ? null : u
    );
  }
  function un(l, t, a, u) {
    var e = zl();
    u = u === void 0 ? null : u;
    var n = e.memoizedState.inst;
    ul !== null && u !== null && Zf(u, ul.memoizedState.deps) ? e.memoizedState = du(t, n, a, u) : (Q.flags |= l, e.memoizedState = du(
      1 | t,
      n,
      a,
      u
    ));
  }
  function ks(l, t) {
    an(8390656, 8, l, t);
  }
  function Ff(l, t) {
    un(2048, 8, l, t);
  }
  function Gd(l) {
    Q.flags |= 4;
    var t = Q.updateQueue;
    if (t === null)
      t = Pe(), Q.updateQueue = t, t.events = [l];
    else {
      var a = t.events;
      a === null ? t.events = [l] : a.push(l);
    }
  }
  function Fs(l) {
    var t = zl().memoizedState;
    return Gd({ ref: t, nextImpl: l }), function() {
      if ((I & 2) !== 0) throw Error(d(440));
      return t.impl.apply(void 0, arguments);
    };
  }
  function Is(l, t) {
    return un(4, 2, l, t);
  }
  function Ps(l, t) {
    return un(4, 4, l, t);
  }
  function l0(l, t) {
    if (typeof t == "function") {
      l = l();
      var a = t(l);
      return function() {
        typeof a == "function" ? a() : t(null);
      };
    }
    if (t != null)
      return l = l(), t.current = l, function() {
        t.current = null;
      };
  }
  function t0(l, t, a) {
    a = a != null ? a.concat([l]) : null, un(4, 4, l0.bind(null, t, l), a);
  }
  function If() {
  }
  function a0(l, t) {
    var a = zl();
    t = t === void 0 ? null : t;
    var u = a.memoizedState;
    return t !== null && Zf(t, u[1]) ? u[0] : (a.memoizedState = [l, t], l);
  }
  function u0(l, t) {
    var a = zl();
    t = t === void 0 ? null : t;
    var u = a.memoizedState;
    if (t !== null && Zf(t, u[1]))
      return u[0];
    if (u = l(), Ga) {
      kt(!0);
      try {
        l();
      } finally {
        kt(!1);
      }
    }
    return a.memoizedState = [u, t], u;
  }
  function Pf(l, t, a) {
    return a === void 0 || (Qt & 1073741824) !== 0 && (L & 261930) === 0 ? l.memoizedState = t : (l.memoizedState = a, l = em(), Q.lanes |= l, ma |= l, a);
  }
  function e0(l, t, a, u) {
    return ut(a, t) ? a : su.current !== null ? (l = Pf(l, a, u), ut(l, t) || (_l = !0), l) : (Qt & 42) === 0 || (Qt & 1073741824) !== 0 && (L & 261930) === 0 ? (_l = !0, l.memoizedState = a) : (l = em(), Q.lanes |= l, ma |= l, t);
  }
  function n0(l, t, a, u, e) {
    var n = M.p;
    M.p = n !== 0 && 8 > n ? n : 8;
    var f = r.T, c = {};
    r.T = c, ac(l, !1, t, a);
    try {
      var i = e(), o = r.S;
      if (o !== null && o(c, i), i !== null && typeof i == "object" && typeof i.then == "function") {
        var S = Rd(
          i,
          u
        );
        Iu(
          l,
          t,
          S,
          st(l)
        );
      } else
        Iu(
          l,
          t,
          u,
          st(l)
        );
    } catch (z) {
      Iu(
        l,
        t,
        { then: function() {
        }, status: "rejected", reason: z },
        st()
      );
    } finally {
      M.p = n, f !== null && c.types !== null && (f.types = c.types), r.T = f;
    }
  }
  function Xd() {
  }
  function lc(l, t, a, u) {
    if (l.tag !== 5) throw Error(d(476));
    var e = f0(l).queue;
    n0(
      l,
      e,
      t,
      Y,
      a === null ? Xd : function() {
        return c0(l), a(u);
      }
    );
  }
  function f0(l) {
    var t = l.memoizedState;
    if (t !== null) return t;
    t = {
      memoizedState: Y,
      baseState: Y,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: jt,
        lastRenderedState: Y
      },
      next: null
    };
    var a = {};
    return t.next = {
      memoizedState: a,
      baseState: a,
      baseQueue: null,
      queue: {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: jt,
        lastRenderedState: a
      },
      next: null
    }, l.memoizedState = t, l = l.alternate, l !== null && (l.memoizedState = t), t;
  }
  function c0(l) {
    var t = f0(l);
    t.next === null && (t = l.alternate.memoizedState), Iu(
      l,
      t.next.queue,
      {},
      st()
    );
  }
  function tc() {
    return Yl(he);
  }
  function i0() {
    return zl().memoizedState;
  }
  function s0() {
    return zl().memoizedState;
  }
  function Qd(l) {
    for (var t = l.return; t !== null; ) {
      switch (t.tag) {
        case 24:
        case 3:
          var a = st();
          l = ea(a);
          var u = na(t, l, a);
          u !== null && (Il(u, t, a), wu(u, t, a)), t = { cache: Nf() }, l.payload = t;
          return;
      }
      t = t.return;
    }
  }
  function jd(l, t, a) {
    var u = st();
    a = {
      lane: u,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, en(l) ? v0(t, a) : (a = rf(l, t, a, u), a !== null && (Il(a, l, u), d0(a, t, u)));
  }
  function m0(l, t, a) {
    var u = st();
    Iu(l, t, a, u);
  }
  function Iu(l, t, a, u) {
    var e = {
      lane: u,
      revertLane: 0,
      gesture: null,
      action: a,
      hasEagerState: !1,
      eagerState: null,
      next: null
    };
    if (en(l)) v0(t, e);
    else {
      var n = l.alternate;
      if (l.lanes === 0 && (n === null || n.lanes === 0) && (n = t.lastRenderedReducer, n !== null))
        try {
          var f = t.lastRenderedState, c = n(f, a);
          if (e.hasEagerState = !0, e.eagerState = c, ut(c, f))
            return Xe(l, t, e, 0), cl === null && Ge(), !1;
        } catch {
        }
      if (a = rf(l, t, e, u), a !== null)
        return Il(a, l, u), d0(a, t, u), !0;
    }
    return !1;
  }
  function ac(l, t, a, u) {
    if (u = {
      lane: 2,
      revertLane: qc(),
      gesture: null,
      action: u,
      hasEagerState: !1,
      eagerState: null,
      next: null
    }, en(l)) {
      if (t) throw Error(d(479));
    } else
      t = rf(
        l,
        a,
        u,
        2
      ), t !== null && Il(t, l, 2);
  }
  function en(l) {
    var t = l.alternate;
    return l === Q || t !== null && t === Q;
  }
  function v0(l, t) {
    mu = Fe = !0;
    var a = l.pending;
    a === null ? t.next = t : (t.next = a.next, a.next = t), l.pending = t;
  }
  function d0(l, t, a) {
    if ((a & 4194048) !== 0) {
      var u = t.lanes;
      u &= l.pendingLanes, a |= u, t.lanes = a, Si(l, a);
    }
  }
  var Pu = {
    readContext: Yl,
    use: ln,
    useCallback: ol,
    useContext: ol,
    useEffect: ol,
    useImperativeHandle: ol,
    useLayoutEffect: ol,
    useInsertionEffect: ol,
    useMemo: ol,
    useReducer: ol,
    useRef: ol,
    useState: ol,
    useDebugValue: ol,
    useDeferredValue: ol,
    useTransition: ol,
    useSyncExternalStore: ol,
    useId: ol,
    useHostTransitionStatus: ol,
    useFormState: ol,
    useActionState: ol,
    useOptimistic: ol,
    useMemoCache: ol,
    useCacheRefresh: ol
  };
  Pu.useEffectEvent = ol;
  var y0 = {
    readContext: Yl,
    use: ln,
    useCallback: function(l, t) {
      return xl().memoizedState = [
        l,
        t === void 0 ? null : t
      ], l;
    },
    useContext: Yl,
    useEffect: ks,
    useImperativeHandle: function(l, t, a) {
      a = a != null ? a.concat([l]) : null, an(
        4194308,
        4,
        l0.bind(null, t, l),
        a
      );
    },
    useLayoutEffect: function(l, t) {
      return an(4194308, 4, l, t);
    },
    useInsertionEffect: function(l, t) {
      an(4, 2, l, t);
    },
    useMemo: function(l, t) {
      var a = xl();
      t = t === void 0 ? null : t;
      var u = l();
      if (Ga) {
        kt(!0);
        try {
          l();
        } finally {
          kt(!1);
        }
      }
      return a.memoizedState = [u, t], u;
    },
    useReducer: function(l, t, a) {
      var u = xl();
      if (a !== void 0) {
        var e = a(t);
        if (Ga) {
          kt(!0);
          try {
            a(t);
          } finally {
            kt(!1);
          }
        }
      } else e = t;
      return u.memoizedState = u.baseState = e, l = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: l,
        lastRenderedState: e
      }, u.queue = l, l = l.dispatch = jd.bind(
        null,
        Q,
        l
      ), [u.memoizedState, l];
    },
    useRef: function(l) {
      var t = xl();
      return l = { current: l }, t.memoizedState = l;
    },
    useState: function(l) {
      l = $f(l);
      var t = l.queue, a = m0.bind(null, Q, t);
      return t.dispatch = a, [l.memoizedState, a];
    },
    useDebugValue: If,
    useDeferredValue: function(l, t) {
      var a = xl();
      return Pf(a, l, t);
    },
    useTransition: function() {
      var l = $f(!1);
      return l = n0.bind(
        null,
        Q,
        l.queue,
        !0,
        !1
      ), xl().memoizedState = l, [!1, l];
    },
    useSyncExternalStore: function(l, t, a) {
      var u = Q, e = xl();
      if (w) {
        if (a === void 0)
          throw Error(d(407));
        a = a();
      } else {
        if (a = t(), cl === null)
          throw Error(d(349));
        (L & 127) !== 0 || qs(u, t, a);
      }
      e.memoizedState = a;
      var n = { value: a, getSnapshot: t };
      return e.queue = n, ks(Ys.bind(null, u, n, l), [
        l
      ]), u.flags |= 2048, du(
        9,
        { destroy: void 0 },
        Bs.bind(
          null,
          u,
          n,
          a,
          t
        ),
        null
      ), a;
    },
    useId: function() {
      var l = xl(), t = cl.identifierPrefix;
      if (w) {
        var a = Dt, u = Ut;
        a = (u & ~(1 << 32 - at(u) - 1)).toString(32) + a, t = "_" + t + "R_" + a, a = Ie++, 0 < a && (t += "H" + a.toString(32)), t += "_";
      } else
        a = Cd++, t = "_" + t + "r_" + a.toString(32) + "_";
      return l.memoizedState = t;
    },
    useHostTransitionStatus: tc,
    useFormState: Ls,
    useActionState: Ls,
    useOptimistic: function(l) {
      var t = xl();
      t.memoizedState = t.baseState = l;
      var a = {
        pending: null,
        lanes: 0,
        dispatch: null,
        lastRenderedReducer: null,
        lastRenderedState: null
      };
      return t.queue = a, t = ac.bind(
        null,
        Q,
        !0,
        a
      ), a.dispatch = t, [l, t];
    },
    useMemoCache: Jf,
    useCacheRefresh: function() {
      return xl().memoizedState = Qd.bind(
        null,
        Q
      );
    },
    useEffectEvent: function(l) {
      var t = xl(), a = { impl: l };
      return t.memoizedState = a, function() {
        if ((I & 2) !== 0)
          throw Error(d(440));
        return a.impl.apply(void 0, arguments);
      };
    }
  }, uc = {
    readContext: Yl,
    use: ln,
    useCallback: a0,
    useContext: Yl,
    useEffect: Ff,
    useImperativeHandle: t0,
    useInsertionEffect: Is,
    useLayoutEffect: Ps,
    useMemo: u0,
    useReducer: tn,
    useRef: $s,
    useState: function() {
      return tn(jt);
    },
    useDebugValue: If,
    useDeferredValue: function(l, t) {
      var a = zl();
      return e0(
        a,
        ul.memoizedState,
        l,
        t
      );
    },
    useTransition: function() {
      var l = tn(jt)[0], t = zl().memoizedState;
      return [
        typeof l == "boolean" ? l : Fu(l),
        t
      ];
    },
    useSyncExternalStore: Cs,
    useId: i0,
    useHostTransitionStatus: tc,
    useFormState: Js,
    useActionState: Js,
    useOptimistic: function(l, t) {
      var a = zl();
      return Qs(a, ul, l, t);
    },
    useMemoCache: Jf,
    useCacheRefresh: s0
  };
  uc.useEffectEvent = Fs;
  var o0 = {
    readContext: Yl,
    use: ln,
    useCallback: a0,
    useContext: Yl,
    useEffect: Ff,
    useImperativeHandle: t0,
    useInsertionEffect: Is,
    useLayoutEffect: Ps,
    useMemo: u0,
    useReducer: Wf,
    useRef: $s,
    useState: function() {
      return Wf(jt);
    },
    useDebugValue: If,
    useDeferredValue: function(l, t) {
      var a = zl();
      return ul === null ? Pf(a, l, t) : e0(
        a,
        ul.memoizedState,
        l,
        t
      );
    },
    useTransition: function() {
      var l = Wf(jt)[0], t = zl().memoizedState;
      return [
        typeof l == "boolean" ? l : Fu(l),
        t
      ];
    },
    useSyncExternalStore: Cs,
    useId: i0,
    useHostTransitionStatus: tc,
    useFormState: Ws,
    useActionState: Ws,
    useOptimistic: function(l, t) {
      var a = zl();
      return ul !== null ? Qs(a, ul, l, t) : (a.baseState = l, [l, a.queue.dispatch]);
    },
    useMemoCache: Jf,
    useCacheRefresh: s0
  };
  o0.useEffectEvent = Fs;
  function ec(l, t, a, u) {
    t = l.memoizedState, a = a(u, t), a = a == null ? t : H({}, t, a), l.memoizedState = a, l.lanes === 0 && (l.updateQueue.baseState = a);
  }
  var nc = {
    enqueueSetState: function(l, t, a) {
      l = l._reactInternals;
      var u = st(), e = ea(u);
      e.payload = t, a != null && (e.callback = a), t = na(l, e, u), t !== null && (Il(t, l, u), wu(t, l, u));
    },
    enqueueReplaceState: function(l, t, a) {
      l = l._reactInternals;
      var u = st(), e = ea(u);
      e.tag = 1, e.payload = t, a != null && (e.callback = a), t = na(l, e, u), t !== null && (Il(t, l, u), wu(t, l, u));
    },
    enqueueForceUpdate: function(l, t) {
      l = l._reactInternals;
      var a = st(), u = ea(a);
      u.tag = 2, t != null && (u.callback = t), t = na(l, u, a), t !== null && (Il(t, l, a), wu(t, l, a));
    }
  };
  function h0(l, t, a, u, e, n, f) {
    return l = l.stateNode, typeof l.shouldComponentUpdate == "function" ? l.shouldComponentUpdate(u, n, f) : t.prototype && t.prototype.isPureReactComponent ? !Qu(a, u) || !Qu(e, n) : !0;
  }
  function g0(l, t, a, u) {
    l = t.state, typeof t.componentWillReceiveProps == "function" && t.componentWillReceiveProps(a, u), typeof t.UNSAFE_componentWillReceiveProps == "function" && t.UNSAFE_componentWillReceiveProps(a, u), t.state !== l && nc.enqueueReplaceState(t, t.state, null);
  }
  function Xa(l, t) {
    var a = t;
    if ("ref" in t) {
      a = {};
      for (var u in t)
        u !== "ref" && (a[u] = t[u]);
    }
    if (l = l.defaultProps) {
      a === t && (a = H({}, a));
      for (var e in l)
        a[e] === void 0 && (a[e] = l[e]);
    }
    return a;
  }
  function S0(l) {
    Ye(l);
  }
  function b0(l) {
    console.error(l);
  }
  function r0(l) {
    Ye(l);
  }
  function nn(l, t) {
    try {
      var a = l.onUncaughtError;
      a(t.value, { componentStack: t.stack });
    } catch (u) {
      setTimeout(function() {
        throw u;
      });
    }
  }
  function E0(l, t, a) {
    try {
      var u = l.onCaughtError;
      u(a.value, {
        componentStack: a.stack,
        errorBoundary: t.tag === 1 ? t.stateNode : null
      });
    } catch (e) {
      setTimeout(function() {
        throw e;
      });
    }
  }
  function fc(l, t, a) {
    return a = ea(a), a.tag = 3, a.payload = { element: null }, a.callback = function() {
      nn(l, t);
    }, a;
  }
  function z0(l) {
    return l = ea(l), l.tag = 3, l;
  }
  function T0(l, t, a, u) {
    var e = a.type.getDerivedStateFromError;
    if (typeof e == "function") {
      var n = u.value;
      l.payload = function() {
        return e(n);
      }, l.callback = function() {
        E0(t, a, u);
      };
    }
    var f = a.stateNode;
    f !== null && typeof f.componentDidCatch == "function" && (l.callback = function() {
      E0(t, a, u), typeof e != "function" && (va === null ? va = /* @__PURE__ */ new Set([this]) : va.add(this));
      var c = u.stack;
      this.componentDidCatch(u.value, {
        componentStack: c !== null ? c : ""
      });
    });
  }
  function Zd(l, t, a, u, e) {
    if (a.flags |= 32768, u !== null && typeof u == "object" && typeof u.then == "function") {
      if (t = a.alternate, t !== null && eu(
        t,
        a,
        e,
        !0
      ), a = nt.current, a !== null) {
        switch (a.tag) {
          case 31:
          case 13:
            return bt === null ? bn() : a.alternate === null && hl === 0 && (hl = 3), a.flags &= -257, a.flags |= 65536, a.lanes = e, u === Je ? a.flags |= 16384 : (t = a.updateQueue, t === null ? a.updateQueue = /* @__PURE__ */ new Set([u]) : t.add(u), Hc(l, u, e)), !1;
          case 22:
            return a.flags |= 65536, u === Je ? a.flags |= 16384 : (t = a.updateQueue, t === null ? (t = {
              transitions: null,
              markerInstances: null,
              retryQueue: /* @__PURE__ */ new Set([u])
            }, a.updateQueue = t) : (a = t.retryQueue, a === null ? t.retryQueue = /* @__PURE__ */ new Set([u]) : a.add(u)), Hc(l, u, e)), !1;
        }
        throw Error(d(435, a.tag));
      }
      return Hc(l, u, e), bn(), !1;
    }
    if (w)
      return t = nt.current, t !== null ? ((t.flags & 65536) === 0 && (t.flags |= 256), t.flags |= 65536, t.lanes = e, u !== Of && (l = Error(d(422), { cause: u }), Vu(ot(l, a)))) : (u !== Of && (t = Error(d(423), {
        cause: u
      }), Vu(
        ot(t, a)
      )), l = l.current.alternate, l.flags |= 65536, e &= -e, l.lanes |= e, u = ot(u, a), e = fc(
        l.stateNode,
        u,
        e
      ), Yf(l, e), hl !== 4 && (hl = 2)), !1;
    var n = Error(d(520), { cause: u });
    if (n = ot(n, a), ce === null ? ce = [n] : ce.push(n), hl !== 4 && (hl = 2), t === null) return !0;
    u = ot(u, a), a = t;
    do {
      switch (a.tag) {
        case 3:
          return a.flags |= 65536, l = e & -e, a.lanes |= l, l = fc(a.stateNode, u, l), Yf(a, l), !1;
        case 1:
          if (t = a.type, n = a.stateNode, (a.flags & 128) === 0 && (typeof t.getDerivedStateFromError == "function" || n !== null && typeof n.componentDidCatch == "function" && (va === null || !va.has(n))))
            return a.flags |= 65536, e &= -e, a.lanes |= e, e = z0(e), T0(
              e,
              l,
              a,
              u
            ), Yf(a, e), !1;
      }
      a = a.return;
    } while (a !== null);
    return !1;
  }
  var cc = Error(d(461)), _l = !1;
  function Gl(l, t, a, u) {
    t.child = l === null ? Ms(t, null, a, u) : Ya(
      t,
      l.child,
      a,
      u
    );
  }
  function A0(l, t, a, u, e) {
    a = a.render;
    var n = t.ref;
    if ("ref" in u) {
      var f = {};
      for (var c in u)
        c !== "ref" && (f[c] = u[c]);
    } else f = u;
    return Ra(t), u = Vf(
      l,
      t,
      a,
      f,
      n,
      e
    ), c = Kf(), l !== null && !_l ? (xf(l, t, e), Zt(l, t, e)) : (w && c && Af(t), t.flags |= 1, Gl(l, t, u, e), t.child);
  }
  function _0(l, t, a, u, e) {
    if (l === null) {
      var n = a.type;
      return typeof n == "function" && !Ef(n) && n.defaultProps === void 0 && a.compare === null ? (t.tag = 15, t.type = n, O0(
        l,
        t,
        n,
        u,
        e
      )) : (l = je(
        a.type,
        null,
        u,
        t,
        t.mode,
        e
      ), l.ref = t.ref, l.return = t, t.child = l);
    }
    if (n = l.child, !hc(l, e)) {
      var f = n.memoizedProps;
      if (a = a.compare, a = a !== null ? a : Qu, a(f, u) && l.ref === t.ref)
        return Zt(l, t, e);
    }
    return t.flags |= 1, l = Bt(n, u), l.ref = t.ref, l.return = t, t.child = l;
  }
  function O0(l, t, a, u, e) {
    if (l !== null) {
      var n = l.memoizedProps;
      if (Qu(n, u) && l.ref === t.ref)
        if (_l = !1, t.pendingProps = u = n, hc(l, e))
          (l.flags & 131072) !== 0 && (_l = !0);
        else
          return t.lanes = l.lanes, Zt(l, t, e);
    }
    return ic(
      l,
      t,
      a,
      u,
      e
    );
  }
  function M0(l, t, a, u) {
    var e = u.children, n = l !== null ? l.memoizedState : null;
    if (l === null && t.stateNode === null && (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), u.mode === "hidden") {
      if ((t.flags & 128) !== 0) {
        if (n = n !== null ? n.baseLanes | a : a, l !== null) {
          for (u = t.child = l.child, e = 0; u !== null; )
            e = e | u.lanes | u.childLanes, u = u.sibling;
          u = e & ~n;
        } else u = 0, t.child = null;
        return U0(
          l,
          t,
          n,
          a,
          u
        );
      }
      if ((a & 536870912) !== 0)
        t.memoizedState = { baseLanes: 0, cachePool: null }, l !== null && xe(
          t,
          n !== null ? n.cachePool : null
        ), n !== null ? ps(t, n) : Xf(), Ns(t);
      else
        return u = t.lanes = 536870912, U0(
          l,
          t,
          n !== null ? n.baseLanes | a : a,
          a,
          u
        );
    } else
      n !== null ? (xe(t, n.cachePool), ps(t, n), ca(), t.memoizedState = null) : (l !== null && xe(t, null), Xf(), ca());
    return Gl(l, t, e, a), t.child;
  }
  function le(l, t) {
    return l !== null && l.tag === 22 || t.stateNode !== null || (t.stateNode = {
      _visibility: 1,
      _pendingMarkers: null,
      _retryCache: null,
      _transitions: null
    }), t.sibling;
  }
  function U0(l, t, a, u, e) {
    var n = Rf();
    return n = n === null ? null : { parent: Tl._currentValue, pool: n }, t.memoizedState = {
      baseLanes: a,
      cachePool: n
    }, l !== null && xe(t, null), Xf(), Ns(t), l !== null && eu(l, t, u, !0), t.childLanes = e, null;
  }
  function fn(l, t) {
    return t = sn(
      { mode: t.mode, children: t.children },
      l.mode
    ), t.ref = l.ref, l.child = t, t.return = l, t;
  }
  function D0(l, t, a) {
    return Ya(t, l.child, null, a), l = fn(t, t.pendingProps), l.flags |= 2, ft(t), t.memoizedState = null, l;
  }
  function Vd(l, t, a) {
    var u = t.pendingProps, e = (t.flags & 128) !== 0;
    if (t.flags &= -129, l === null) {
      if (w) {
        if (u.mode === "hidden")
          return l = fn(t, u), t.lanes = 536870912, le(null, l);
        if (jf(t), (l = ml) ? (l = jm(
          l,
          St
        ), l = l !== null && l.data === "&" ? l : null, l !== null && (t.memoizedState = {
          dehydrated: l,
          treeContext: Pt !== null ? { id: Ut, overflow: Dt } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = vs(l), a.return = t, t.child = a, Bl = t, ml = null)) : l = null, l === null) throw ta(t);
        return t.lanes = 536870912, null;
      }
      return fn(t, u);
    }
    var n = l.memoizedState;
    if (n !== null) {
      var f = n.dehydrated;
      if (jf(t), e)
        if (t.flags & 256)
          t.flags &= -257, t = D0(
            l,
            t,
            a
          );
        else if (t.memoizedState !== null)
          t.child = l.child, t.flags |= 128, t = null;
        else throw Error(d(558));
      else if (_l || eu(l, t, a, !1), e = (a & l.childLanes) !== 0, _l || e) {
        if (u = cl, u !== null && (f = bi(u, a), f !== 0 && f !== n.retryLane))
          throw n.retryLane = f, Da(l, f), Il(u, l, f), cc;
        bn(), t = D0(
          l,
          t,
          a
        );
      } else
        l = n.treeContext, ml = rt(f.nextSibling), Bl = t, w = !0, la = null, St = !1, l !== null && os(t, l), t = fn(t, u), t.flags |= 4096;
      return t;
    }
    return l = Bt(l.child, {
      mode: u.mode,
      children: u.children
    }), l.ref = t.ref, t.child = l, l.return = t, l;
  }
  function cn(l, t) {
    var a = t.ref;
    if (a === null)
      l !== null && l.ref !== null && (t.flags |= 4194816);
    else {
      if (typeof a != "function" && typeof a != "object")
        throw Error(d(284));
      (l === null || l.ref !== a) && (t.flags |= 4194816);
    }
  }
  function ic(l, t, a, u, e) {
    return Ra(t), a = Vf(
      l,
      t,
      a,
      u,
      void 0,
      e
    ), u = Kf(), l !== null && !_l ? (xf(l, t, e), Zt(l, t, e)) : (w && u && Af(t), t.flags |= 1, Gl(l, t, a, e), t.child);
  }
  function p0(l, t, a, u, e, n) {
    return Ra(t), t.updateQueue = null, a = Rs(
      t,
      u,
      a,
      e
    ), Hs(l), u = Kf(), l !== null && !_l ? (xf(l, t, n), Zt(l, t, n)) : (w && u && Af(t), t.flags |= 1, Gl(l, t, a, n), t.child);
  }
  function N0(l, t, a, u, e) {
    if (Ra(t), t.stateNode === null) {
      var n = lu, f = a.contextType;
      typeof f == "object" && f !== null && (n = Yl(f)), n = new a(u, n), t.memoizedState = n.state !== null && n.state !== void 0 ? n.state : null, n.updater = nc, t.stateNode = n, n._reactInternals = t, n = t.stateNode, n.props = u, n.state = t.memoizedState, n.refs = {}, qf(t), f = a.contextType, n.context = typeof f == "object" && f !== null ? Yl(f) : lu, n.state = t.memoizedState, f = a.getDerivedStateFromProps, typeof f == "function" && (ec(
        t,
        a,
        f,
        u
      ), n.state = t.memoizedState), typeof a.getDerivedStateFromProps == "function" || typeof n.getSnapshotBeforeUpdate == "function" || typeof n.UNSAFE_componentWillMount != "function" && typeof n.componentWillMount != "function" || (f = n.state, typeof n.componentWillMount == "function" && n.componentWillMount(), typeof n.UNSAFE_componentWillMount == "function" && n.UNSAFE_componentWillMount(), f !== n.state && nc.enqueueReplaceState(n, n.state, null), $u(t, u, n, e), Wu(), n.state = t.memoizedState), typeof n.componentDidMount == "function" && (t.flags |= 4194308), u = !0;
    } else if (l === null) {
      n = t.stateNode;
      var c = t.memoizedProps, i = Xa(a, c);
      n.props = i;
      var o = n.context, S = a.contextType;
      f = lu, typeof S == "object" && S !== null && (f = Yl(S));
      var z = a.getDerivedStateFromProps;
      S = typeof z == "function" || typeof n.getSnapshotBeforeUpdate == "function", c = t.pendingProps !== c, S || typeof n.UNSAFE_componentWillReceiveProps != "function" && typeof n.componentWillReceiveProps != "function" || (c || o !== f) && g0(
        t,
        n,
        u,
        f
      ), ua = !1;
      var h = t.memoizedState;
      n.state = h, $u(t, u, n, e), Wu(), o = t.memoizedState, c || h !== o || ua ? (typeof z == "function" && (ec(
        t,
        a,
        z,
        u
      ), o = t.memoizedState), (i = ua || h0(
        t,
        a,
        i,
        u,
        h,
        o,
        f
      )) ? (S || typeof n.UNSAFE_componentWillMount != "function" && typeof n.componentWillMount != "function" || (typeof n.componentWillMount == "function" && n.componentWillMount(), typeof n.UNSAFE_componentWillMount == "function" && n.UNSAFE_componentWillMount()), typeof n.componentDidMount == "function" && (t.flags |= 4194308)) : (typeof n.componentDidMount == "function" && (t.flags |= 4194308), t.memoizedProps = u, t.memoizedState = o), n.props = u, n.state = o, n.context = f, u = i) : (typeof n.componentDidMount == "function" && (t.flags |= 4194308), u = !1);
    } else {
      n = t.stateNode, Bf(l, t), f = t.memoizedProps, S = Xa(a, f), n.props = S, z = t.pendingProps, h = n.context, o = a.contextType, i = lu, typeof o == "object" && o !== null && (i = Yl(o)), c = a.getDerivedStateFromProps, (o = typeof c == "function" || typeof n.getSnapshotBeforeUpdate == "function") || typeof n.UNSAFE_componentWillReceiveProps != "function" && typeof n.componentWillReceiveProps != "function" || (f !== z || h !== i) && g0(
        t,
        n,
        u,
        i
      ), ua = !1, h = t.memoizedState, n.state = h, $u(t, u, n, e), Wu();
      var g = t.memoizedState;
      f !== z || h !== g || ua || l !== null && l.dependencies !== null && Ve(l.dependencies) ? (typeof c == "function" && (ec(
        t,
        a,
        c,
        u
      ), g = t.memoizedState), (S = ua || h0(
        t,
        a,
        S,
        u,
        h,
        g,
        i
      ) || l !== null && l.dependencies !== null && Ve(l.dependencies)) ? (o || typeof n.UNSAFE_componentWillUpdate != "function" && typeof n.componentWillUpdate != "function" || (typeof n.componentWillUpdate == "function" && n.componentWillUpdate(u, g, i), typeof n.UNSAFE_componentWillUpdate == "function" && n.UNSAFE_componentWillUpdate(
        u,
        g,
        i
      )), typeof n.componentDidUpdate == "function" && (t.flags |= 4), typeof n.getSnapshotBeforeUpdate == "function" && (t.flags |= 1024)) : (typeof n.componentDidUpdate != "function" || f === l.memoizedProps && h === l.memoizedState || (t.flags |= 4), typeof n.getSnapshotBeforeUpdate != "function" || f === l.memoizedProps && h === l.memoizedState || (t.flags |= 1024), t.memoizedProps = u, t.memoizedState = g), n.props = u, n.state = g, n.context = i, u = S) : (typeof n.componentDidUpdate != "function" || f === l.memoizedProps && h === l.memoizedState || (t.flags |= 4), typeof n.getSnapshotBeforeUpdate != "function" || f === l.memoizedProps && h === l.memoizedState || (t.flags |= 1024), u = !1);
    }
    return n = u, cn(l, t), u = (t.flags & 128) !== 0, n || u ? (n = t.stateNode, a = u && typeof a.getDerivedStateFromError != "function" ? null : n.render(), t.flags |= 1, l !== null && u ? (t.child = Ya(
      t,
      l.child,
      null,
      e
    ), t.child = Ya(
      t,
      null,
      a,
      e
    )) : Gl(l, t, a, e), t.memoizedState = n.state, l = t.child) : l = Zt(
      l,
      t,
      e
    ), l;
  }
  function H0(l, t, a, u) {
    return Na(), t.flags |= 256, Gl(l, t, a, u), t.child;
  }
  var sc = {
    dehydrated: null,
    treeContext: null,
    retryLane: 0,
    hydrationErrors: null
  };
  function mc(l) {
    return { baseLanes: l, cachePool: Es() };
  }
  function vc(l, t, a) {
    return l = l !== null ? l.childLanes & ~a : 0, t && (l |= it), l;
  }
  function R0(l, t, a) {
    var u = t.pendingProps, e = !1, n = (t.flags & 128) !== 0, f;
    if ((f = n) || (f = l !== null && l.memoizedState === null ? !1 : (El.current & 2) !== 0), f && (e = !0, t.flags &= -129), f = (t.flags & 32) !== 0, t.flags &= -33, l === null) {
      if (w) {
        if (e ? fa(t) : ca(), (l = ml) ? (l = jm(
          l,
          St
        ), l = l !== null && l.data !== "&" ? l : null, l !== null && (t.memoizedState = {
          dehydrated: l,
          treeContext: Pt !== null ? { id: Ut, overflow: Dt } : null,
          retryLane: 536870912,
          hydrationErrors: null
        }, a = vs(l), a.return = t, t.child = a, Bl = t, ml = null)) : l = null, l === null) throw ta(t);
        return wc(l) ? t.lanes = 32 : t.lanes = 536870912, null;
      }
      var c = u.children;
      return u = u.fallback, e ? (ca(), e = t.mode, c = sn(
        { mode: "hidden", children: c },
        e
      ), u = pa(
        u,
        e,
        a,
        null
      ), c.return = t, u.return = t, c.sibling = u, t.child = c, u = t.child, u.memoizedState = mc(a), u.childLanes = vc(
        l,
        f,
        a
      ), t.memoizedState = sc, le(null, u)) : (fa(t), dc(t, c));
    }
    var i = l.memoizedState;
    if (i !== null && (c = i.dehydrated, c !== null)) {
      if (n)
        t.flags & 256 ? (fa(t), t.flags &= -257, t = yc(
          l,
          t,
          a
        )) : t.memoizedState !== null ? (ca(), t.child = l.child, t.flags |= 128, t = null) : (ca(), c = u.fallback, e = t.mode, u = sn(
          { mode: "visible", children: u.children },
          e
        ), c = pa(
          c,
          e,
          a,
          null
        ), c.flags |= 2, u.return = t, c.return = t, u.sibling = c, t.child = u, Ya(
          t,
          l.child,
          null,
          a
        ), u = t.child, u.memoizedState = mc(a), u.childLanes = vc(
          l,
          f,
          a
        ), t.memoizedState = sc, t = le(null, u));
      else if (fa(t), wc(c)) {
        if (f = c.nextSibling && c.nextSibling.dataset, f) var o = f.dgst;
        f = o, u = Error(d(419)), u.stack = "", u.digest = f, Vu({ value: u, source: null, stack: null }), t = yc(
          l,
          t,
          a
        );
      } else if (_l || eu(l, t, a, !1), f = (a & l.childLanes) !== 0, _l || f) {
        if (f = cl, f !== null && (u = bi(f, a), u !== 0 && u !== i.retryLane))
          throw i.retryLane = u, Da(l, u), Il(f, l, u), cc;
        Jc(c) || bn(), t = yc(
          l,
          t,
          a
        );
      } else
        Jc(c) ? (t.flags |= 192, t.child = l.child, t = null) : (l = i.treeContext, ml = rt(
          c.nextSibling
        ), Bl = t, w = !0, la = null, St = !1, l !== null && os(t, l), t = dc(
          t,
          u.children
        ), t.flags |= 4096);
      return t;
    }
    return e ? (ca(), c = u.fallback, e = t.mode, i = l.child, o = i.sibling, u = Bt(i, {
      mode: "hidden",
      children: u.children
    }), u.subtreeFlags = i.subtreeFlags & 65011712, o !== null ? c = Bt(
      o,
      c
    ) : (c = pa(
      c,
      e,
      a,
      null
    ), c.flags |= 2), c.return = t, u.return = t, u.sibling = c, t.child = u, le(null, u), u = t.child, c = l.child.memoizedState, c === null ? c = mc(a) : (e = c.cachePool, e !== null ? (i = Tl._currentValue, e = e.parent !== i ? { parent: i, pool: i } : e) : e = Es(), c = {
      baseLanes: c.baseLanes | a,
      cachePool: e
    }), u.memoizedState = c, u.childLanes = vc(
      l,
      f,
      a
    ), t.memoizedState = sc, le(l.child, u)) : (fa(t), a = l.child, l = a.sibling, a = Bt(a, {
      mode: "visible",
      children: u.children
    }), a.return = t, a.sibling = null, l !== null && (f = t.deletions, f === null ? (t.deletions = [l], t.flags |= 16) : f.push(l)), t.child = a, t.memoizedState = null, a);
  }
  function dc(l, t) {
    return t = sn(
      { mode: "visible", children: t },
      l.mode
    ), t.return = l, l.child = t;
  }
  function sn(l, t) {
    return l = et(22, l, null, t), l.lanes = 0, l;
  }
  function yc(l, t, a) {
    return Ya(t, l.child, null, a), l = dc(
      t,
      t.pendingProps.children
    ), l.flags |= 2, t.memoizedState = null, l;
  }
  function C0(l, t, a) {
    l.lanes |= t;
    var u = l.alternate;
    u !== null && (u.lanes |= t), Df(l.return, t, a);
  }
  function oc(l, t, a, u, e, n) {
    var f = l.memoizedState;
    f === null ? l.memoizedState = {
      isBackwards: t,
      rendering: null,
      renderingStartTime: 0,
      last: u,
      tail: a,
      tailMode: e,
      treeForkCount: n
    } : (f.isBackwards = t, f.rendering = null, f.renderingStartTime = 0, f.last = u, f.tail = a, f.tailMode = e, f.treeForkCount = n);
  }
  function q0(l, t, a) {
    var u = t.pendingProps, e = u.revealOrder, n = u.tail;
    u = u.children;
    var f = El.current, c = (f & 2) !== 0;
    if (c ? (f = f & 1 | 2, t.flags |= 128) : f &= 1, U(El, f), Gl(l, t, u, a), u = w ? Zu : 0, !c && l !== null && (l.flags & 128) !== 0)
      l: for (l = t.child; l !== null; ) {
        if (l.tag === 13)
          l.memoizedState !== null && C0(l, a, t);
        else if (l.tag === 19)
          C0(l, a, t);
        else if (l.child !== null) {
          l.child.return = l, l = l.child;
          continue;
        }
        if (l === t) break l;
        for (; l.sibling === null; ) {
          if (l.return === null || l.return === t)
            break l;
          l = l.return;
        }
        l.sibling.return = l.return, l = l.sibling;
      }
    switch (e) {
      case "forwards":
        for (a = t.child, e = null; a !== null; )
          l = a.alternate, l !== null && ke(l) === null && (e = a), a = a.sibling;
        a = e, a === null ? (e = t.child, t.child = null) : (e = a.sibling, a.sibling = null), oc(
          t,
          !1,
          e,
          a,
          n,
          u
        );
        break;
      case "backwards":
      case "unstable_legacy-backwards":
        for (a = null, e = t.child, t.child = null; e !== null; ) {
          if (l = e.alternate, l !== null && ke(l) === null) {
            t.child = e;
            break;
          }
          l = e.sibling, e.sibling = a, a = e, e = l;
        }
        oc(
          t,
          !0,
          a,
          null,
          n,
          u
        );
        break;
      case "together":
        oc(
          t,
          !1,
          null,
          null,
          void 0,
          u
        );
        break;
      default:
        t.memoizedState = null;
    }
    return t.child;
  }
  function Zt(l, t, a) {
    if (l !== null && (t.dependencies = l.dependencies), ma |= t.lanes, (a & t.childLanes) === 0)
      if (l !== null) {
        if (eu(
          l,
          t,
          a,
          !1
        ), (a & t.childLanes) === 0)
          return null;
      } else return null;
    if (l !== null && t.child !== l.child)
      throw Error(d(153));
    if (t.child !== null) {
      for (l = t.child, a = Bt(l, l.pendingProps), t.child = a, a.return = t; l.sibling !== null; )
        l = l.sibling, a = a.sibling = Bt(l, l.pendingProps), a.return = t;
      a.sibling = null;
    }
    return t.child;
  }
  function hc(l, t) {
    return (l.lanes & t) !== 0 ? !0 : (l = l.dependencies, !!(l !== null && Ve(l)));
  }
  function Kd(l, t, a) {
    switch (t.tag) {
      case 3:
        Kl(t, t.stateNode.containerInfo), aa(t, Tl, l.memoizedState.cache), Na();
        break;
      case 27:
      case 5:
        Mu(t);
        break;
      case 4:
        Kl(t, t.stateNode.containerInfo);
        break;
      case 10:
        aa(
          t,
          t.type,
          t.memoizedProps.value
        );
        break;
      case 31:
        if (t.memoizedState !== null)
          return t.flags |= 128, jf(t), null;
        break;
      case 13:
        var u = t.memoizedState;
        if (u !== null)
          return u.dehydrated !== null ? (fa(t), t.flags |= 128, null) : (a & t.child.childLanes) !== 0 ? R0(l, t, a) : (fa(t), l = Zt(
            l,
            t,
            a
          ), l !== null ? l.sibling : null);
        fa(t);
        break;
      case 19:
        var e = (l.flags & 128) !== 0;
        if (u = (a & t.childLanes) !== 0, u || (eu(
          l,
          t,
          a,
          !1
        ), u = (a & t.childLanes) !== 0), e) {
          if (u)
            return q0(
              l,
              t,
              a
            );
          t.flags |= 128;
        }
        if (e = t.memoizedState, e !== null && (e.rendering = null, e.tail = null, e.lastEffect = null), U(El, El.current), u) break;
        return null;
      case 22:
        return t.lanes = 0, M0(
          l,
          t,
          a,
          t.pendingProps
        );
      case 24:
        aa(t, Tl, l.memoizedState.cache);
    }
    return Zt(l, t, a);
  }
  function B0(l, t, a) {
    if (l !== null)
      if (l.memoizedProps !== t.pendingProps)
        _l = !0;
      else {
        if (!hc(l, a) && (t.flags & 128) === 0)
          return _l = !1, Kd(
            l,
            t,
            a
          );
        _l = (l.flags & 131072) !== 0;
      }
    else
      _l = !1, w && (t.flags & 1048576) !== 0 && ys(t, Zu, t.index);
    switch (t.lanes = 0, t.tag) {
      case 16:
        l: {
          var u = t.pendingProps;
          if (l = qa(t.elementType), t.type = l, typeof l == "function")
            Ef(l) ? (u = Xa(l, u), t.tag = 1, t = N0(
              null,
              t,
              l,
              u,
              a
            )) : (t.tag = 0, t = ic(
              null,
              t,
              l,
              u,
              a
            ));
          else {
            if (l != null) {
              var e = l.$$typeof;
              if (e === Ll) {
                t.tag = 11, t = A0(
                  null,
                  t,
                  l,
                  u,
                  a
                );
                break l;
              } else if (e === b) {
                t.tag = 14, t = _0(
                  null,
                  t,
                  l,
                  u,
                  a
                );
                break l;
              }
            }
            throw t = Ht(l) || l, Error(d(306, t, ""));
          }
        }
        return t;
      case 0:
        return ic(
          l,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 1:
        return u = t.type, e = Xa(
          u,
          t.pendingProps
        ), N0(
          l,
          t,
          u,
          e,
          a
        );
      case 3:
        l: {
          if (Kl(
            t,
            t.stateNode.containerInfo
          ), l === null) throw Error(d(387));
          u = t.pendingProps;
          var n = t.memoizedState;
          e = n.element, Bf(l, t), $u(t, u, null, a);
          var f = t.memoizedState;
          if (u = f.cache, aa(t, Tl, u), u !== n.cache && pf(
            t,
            [Tl],
            a,
            !0
          ), Wu(), u = f.element, n.isDehydrated)
            if (n = {
              element: u,
              isDehydrated: !1,
              cache: f.cache
            }, t.updateQueue.baseState = n, t.memoizedState = n, t.flags & 256) {
              t = H0(
                l,
                t,
                u,
                a
              );
              break l;
            } else if (u !== e) {
              e = ot(
                Error(d(424)),
                t
              ), Vu(e), t = H0(
                l,
                t,
                u,
                a
              );
              break l;
            } else
              for (l = t.stateNode.containerInfo, l.nodeType === 9 ? l = l.body : l = l.nodeName === "HTML" ? l.ownerDocument.body : l, ml = rt(l.firstChild), Bl = t, w = !0, la = null, St = !0, a = Ms(
                t,
                null,
                u,
                a
              ), t.child = a; a; )
                a.flags = a.flags & -3 | 4096, a = a.sibling;
          else {
            if (Na(), u === e) {
              t = Zt(
                l,
                t,
                a
              );
              break l;
            }
            Gl(l, t, u, a);
          }
          t = t.child;
        }
        return t;
      case 26:
        return cn(l, t), l === null ? (a = Jm(
          t.type,
          null,
          t.pendingProps,
          null
        )) ? t.memoizedState = a : w || (a = t.type, l = t.pendingProps, u = On(
          V.current
        ).createElement(a), u[ql] = t, u[Jl] = l, Xl(u, a, l), Nl(u), t.stateNode = u) : t.memoizedState = Jm(
          t.type,
          l.memoizedProps,
          t.pendingProps,
          l.memoizedState
        ), null;
      case 27:
        return Mu(t), l === null && w && (u = t.stateNode = Km(
          t.type,
          t.pendingProps,
          V.current
        ), Bl = t, St = !0, e = ml, ha(t.type) ? (Wc = e, ml = rt(u.firstChild)) : ml = e), Gl(
          l,
          t,
          t.pendingProps.children,
          a
        ), cn(l, t), l === null && (t.flags |= 4194304), t.child;
      case 5:
        return l === null && w && ((e = u = ml) && (u = ry(
          u,
          t.type,
          t.pendingProps,
          St
        ), u !== null ? (t.stateNode = u, Bl = t, ml = rt(u.firstChild), St = !1, e = !0) : e = !1), e || ta(t)), Mu(t), e = t.type, n = t.pendingProps, f = l !== null ? l.memoizedProps : null, u = n.children, Kc(e, n) ? u = null : f !== null && Kc(e, f) && (t.flags |= 32), t.memoizedState !== null && (e = Vf(
          l,
          t,
          qd,
          null,
          null,
          a
        ), he._currentValue = e), cn(l, t), Gl(l, t, u, a), t.child;
      case 6:
        return l === null && w && ((l = a = ml) && (a = Ey(
          a,
          t.pendingProps,
          St
        ), a !== null ? (t.stateNode = a, Bl = t, ml = null, l = !0) : l = !1), l || ta(t)), null;
      case 13:
        return R0(l, t, a);
      case 4:
        return Kl(
          t,
          t.stateNode.containerInfo
        ), u = t.pendingProps, l === null ? t.child = Ya(
          t,
          null,
          u,
          a
        ) : Gl(l, t, u, a), t.child;
      case 11:
        return A0(
          l,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 7:
        return Gl(
          l,
          t,
          t.pendingProps,
          a
        ), t.child;
      case 8:
        return Gl(
          l,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 12:
        return Gl(
          l,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 10:
        return u = t.pendingProps, aa(t, t.type, u.value), Gl(l, t, u.children, a), t.child;
      case 9:
        return e = t.type._context, u = t.pendingProps.children, Ra(t), e = Yl(e), u = u(e), t.flags |= 1, Gl(l, t, u, a), t.child;
      case 14:
        return _0(
          l,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 15:
        return O0(
          l,
          t,
          t.type,
          t.pendingProps,
          a
        );
      case 19:
        return q0(l, t, a);
      case 31:
        return Vd(l, t, a);
      case 22:
        return M0(
          l,
          t,
          a,
          t.pendingProps
        );
      case 24:
        return Ra(t), u = Yl(Tl), l === null ? (e = Rf(), e === null && (e = cl, n = Nf(), e.pooledCache = n, n.refCount++, n !== null && (e.pooledCacheLanes |= a), e = n), t.memoizedState = { parent: u, cache: e }, qf(t), aa(t, Tl, e)) : ((l.lanes & a) !== 0 && (Bf(l, t), $u(t, null, null, a), Wu()), e = l.memoizedState, n = t.memoizedState, e.parent !== u ? (e = { parent: u, cache: u }, t.memoizedState = e, t.lanes === 0 && (t.memoizedState = t.updateQueue.baseState = e), aa(t, Tl, u)) : (u = n.cache, aa(t, Tl, u), u !== e.cache && pf(
          t,
          [Tl],
          a,
          !0
        ))), Gl(
          l,
          t,
          t.pendingProps.children,
          a
        ), t.child;
      case 29:
        throw t.pendingProps;
    }
    throw Error(d(156, t.tag));
  }
  function Vt(l) {
    l.flags |= 4;
  }
  function gc(l, t, a, u, e) {
    if ((t = (l.mode & 32) !== 0) && (t = !1), t) {
      if (l.flags |= 16777216, (e & 335544128) === e)
        if (l.stateNode.complete) l.flags |= 8192;
        else if (im()) l.flags |= 8192;
        else
          throw Ba = Je, Cf;
    } else l.flags &= -16777217;
  }
  function Y0(l, t) {
    if (t.type !== "stylesheet" || (t.state.loading & 4) !== 0)
      l.flags &= -16777217;
    else if (l.flags |= 16777216, !Fm(t))
      if (im()) l.flags |= 8192;
      else
        throw Ba = Je, Cf;
  }
  function mn(l, t) {
    t !== null && (l.flags |= 4), l.flags & 16384 && (t = l.tag !== 22 ? hi() : 536870912, l.lanes |= t, gu |= t);
  }
  function te(l, t) {
    if (!w)
      switch (l.tailMode) {
        case "hidden":
          t = l.tail;
          for (var a = null; t !== null; )
            t.alternate !== null && (a = t), t = t.sibling;
          a === null ? l.tail = null : a.sibling = null;
          break;
        case "collapsed":
          a = l.tail;
          for (var u = null; a !== null; )
            a.alternate !== null && (u = a), a = a.sibling;
          u === null ? t || l.tail === null ? l.tail = null : l.tail.sibling = null : u.sibling = null;
      }
  }
  function vl(l) {
    var t = l.alternate !== null && l.alternate.child === l.child, a = 0, u = 0;
    if (t)
      for (var e = l.child; e !== null; )
        a |= e.lanes | e.childLanes, u |= e.subtreeFlags & 65011712, u |= e.flags & 65011712, e.return = l, e = e.sibling;
    else
      for (e = l.child; e !== null; )
        a |= e.lanes | e.childLanes, u |= e.subtreeFlags, u |= e.flags, e.return = l, e = e.sibling;
    return l.subtreeFlags |= u, l.childLanes = a, t;
  }
  function xd(l, t, a) {
    var u = t.pendingProps;
    switch (_f(t), t.tag) {
      case 16:
      case 15:
      case 0:
      case 11:
      case 7:
      case 8:
      case 12:
      case 9:
      case 14:
        return vl(t), null;
      case 1:
        return vl(t), null;
      case 3:
        return a = t.stateNode, u = null, l !== null && (u = l.memoizedState.cache), t.memoizedState.cache !== u && (t.flags |= 2048), Xt(Tl), rl(), a.pendingContext && (a.context = a.pendingContext, a.pendingContext = null), (l === null || l.child === null) && (uu(t) ? Vt(t) : l === null || l.memoizedState.isDehydrated && (t.flags & 256) === 0 || (t.flags |= 1024, Mf())), vl(t), null;
      case 26:
        var e = t.type, n = t.memoizedState;
        return l === null ? (Vt(t), n !== null ? (vl(t), Y0(t, n)) : (vl(t), gc(
          t,
          e,
          null,
          u,
          a
        ))) : n ? n !== l.memoizedState ? (Vt(t), vl(t), Y0(t, n)) : (vl(t), t.flags &= -16777217) : (l = l.memoizedProps, l !== u && Vt(t), vl(t), gc(
          t,
          e,
          l,
          u,
          a
        )), null;
      case 27:
        if (Ee(t), a = V.current, e = t.type, l !== null && t.stateNode != null)
          l.memoizedProps !== u && Vt(t);
        else {
          if (!u) {
            if (t.stateNode === null)
              throw Error(d(166));
            return vl(t), null;
          }
          l = N.current, uu(t) ? hs(t) : (l = Km(e, u, a), t.stateNode = l, Vt(t));
        }
        return vl(t), null;
      case 5:
        if (Ee(t), e = t.type, l !== null && t.stateNode != null)
          l.memoizedProps !== u && Vt(t);
        else {
          if (!u) {
            if (t.stateNode === null)
              throw Error(d(166));
            return vl(t), null;
          }
          if (n = N.current, uu(t))
            hs(t);
          else {
            var f = On(
              V.current
            );
            switch (n) {
              case 1:
                n = f.createElementNS(
                  "http://www.w3.org/2000/svg",
                  e
                );
                break;
              case 2:
                n = f.createElementNS(
                  "http://www.w3.org/1998/Math/MathML",
                  e
                );
                break;
              default:
                switch (e) {
                  case "svg":
                    n = f.createElementNS(
                      "http://www.w3.org/2000/svg",
                      e
                    );
                    break;
                  case "math":
                    n = f.createElementNS(
                      "http://www.w3.org/1998/Math/MathML",
                      e
                    );
                    break;
                  case "script":
                    n = f.createElement("div"), n.innerHTML = "<script><\/script>", n = n.removeChild(
                      n.firstChild
                    );
                    break;
                  case "select":
                    n = typeof u.is == "string" ? f.createElement("select", {
                      is: u.is
                    }) : f.createElement("select"), u.multiple ? n.multiple = !0 : u.size && (n.size = u.size);
                    break;
                  default:
                    n = typeof u.is == "string" ? f.createElement(e, { is: u.is }) : f.createElement(e);
                }
            }
            n[ql] = t, n[Jl] = u;
            l: for (f = t.child; f !== null; ) {
              if (f.tag === 5 || f.tag === 6)
                n.appendChild(f.stateNode);
              else if (f.tag !== 4 && f.tag !== 27 && f.child !== null) {
                f.child.return = f, f = f.child;
                continue;
              }
              if (f === t) break l;
              for (; f.sibling === null; ) {
                if (f.return === null || f.return === t)
                  break l;
                f = f.return;
              }
              f.sibling.return = f.return, f = f.sibling;
            }
            t.stateNode = n;
            l: switch (Xl(n, e, u), e) {
              case "button":
              case "input":
              case "select":
              case "textarea":
                u = !!u.autoFocus;
                break l;
              case "img":
                u = !0;
                break l;
              default:
                u = !1;
            }
            u && Vt(t);
          }
        }
        return vl(t), gc(
          t,
          t.type,
          l === null ? null : l.memoizedProps,
          t.pendingProps,
          a
        ), null;
      case 6:
        if (l && t.stateNode != null)
          l.memoizedProps !== u && Vt(t);
        else {
          if (typeof u != "string" && t.stateNode === null)
            throw Error(d(166));
          if (l = V.current, uu(t)) {
            if (l = t.stateNode, a = t.memoizedProps, u = null, e = Bl, e !== null)
              switch (e.tag) {
                case 27:
                case 5:
                  u = e.memoizedProps;
              }
            l[ql] = t, l = !!(l.nodeValue === a || u !== null && u.suppressHydrationWarning === !0 || Rm(l.nodeValue, a)), l || ta(t, !0);
          } else
            l = On(l).createTextNode(
              u
            ), l[ql] = t, t.stateNode = l;
        }
        return vl(t), null;
      case 31:
        if (a = t.memoizedState, l === null || l.memoizedState !== null) {
          if (u = uu(t), a !== null) {
            if (l === null) {
              if (!u) throw Error(d(318));
              if (l = t.memoizedState, l = l !== null ? l.dehydrated : null, !l) throw Error(d(557));
              l[ql] = t;
            } else
              Na(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            vl(t), l = !1;
          } else
            a = Mf(), l !== null && l.memoizedState !== null && (l.memoizedState.hydrationErrors = a), l = !0;
          if (!l)
            return t.flags & 256 ? (ft(t), t) : (ft(t), null);
          if ((t.flags & 128) !== 0)
            throw Error(d(558));
        }
        return vl(t), null;
      case 13:
        if (u = t.memoizedState, l === null || l.memoizedState !== null && l.memoizedState.dehydrated !== null) {
          if (e = uu(t), u !== null && u.dehydrated !== null) {
            if (l === null) {
              if (!e) throw Error(d(318));
              if (e = t.memoizedState, e = e !== null ? e.dehydrated : null, !e) throw Error(d(317));
              e[ql] = t;
            } else
              Na(), (t.flags & 128) === 0 && (t.memoizedState = null), t.flags |= 4;
            vl(t), e = !1;
          } else
            e = Mf(), l !== null && l.memoizedState !== null && (l.memoizedState.hydrationErrors = e), e = !0;
          if (!e)
            return t.flags & 256 ? (ft(t), t) : (ft(t), null);
        }
        return ft(t), (t.flags & 128) !== 0 ? (t.lanes = a, t) : (a = u !== null, l = l !== null && l.memoizedState !== null, a && (u = t.child, e = null, u.alternate !== null && u.alternate.memoizedState !== null && u.alternate.memoizedState.cachePool !== null && (e = u.alternate.memoizedState.cachePool.pool), n = null, u.memoizedState !== null && u.memoizedState.cachePool !== null && (n = u.memoizedState.cachePool.pool), n !== e && (u.flags |= 2048)), a !== l && a && (t.child.flags |= 8192), mn(t, t.updateQueue), vl(t), null);
      case 4:
        return rl(), l === null && Xc(t.stateNode.containerInfo), vl(t), null;
      case 10:
        return Xt(t.type), vl(t), null;
      case 19:
        if (T(El), u = t.memoizedState, u === null) return vl(t), null;
        if (e = (t.flags & 128) !== 0, n = u.rendering, n === null)
          if (e) te(u, !1);
          else {
            if (hl !== 0 || l !== null && (l.flags & 128) !== 0)
              for (l = t.child; l !== null; ) {
                if (n = ke(l), n !== null) {
                  for (t.flags |= 128, te(u, !1), l = n.updateQueue, t.updateQueue = l, mn(t, l), t.subtreeFlags = 0, l = a, a = t.child; a !== null; )
                    ms(a, l), a = a.sibling;
                  return U(
                    El,
                    El.current & 1 | 2
                  ), w && Yt(t, u.treeForkCount), t.child;
                }
                l = l.sibling;
              }
            u.tail !== null && lt() > hn && (t.flags |= 128, e = !0, te(u, !1), t.lanes = 4194304);
          }
        else {
          if (!e)
            if (l = ke(n), l !== null) {
              if (t.flags |= 128, e = !0, l = l.updateQueue, t.updateQueue = l, mn(t, l), te(u, !0), u.tail === null && u.tailMode === "hidden" && !n.alternate && !w)
                return vl(t), null;
            } else
              2 * lt() - u.renderingStartTime > hn && a !== 536870912 && (t.flags |= 128, e = !0, te(u, !1), t.lanes = 4194304);
          u.isBackwards ? (n.sibling = t.child, t.child = n) : (l = u.last, l !== null ? l.sibling = n : t.child = n, u.last = n);
        }
        return u.tail !== null ? (l = u.tail, u.rendering = l, u.tail = l.sibling, u.renderingStartTime = lt(), l.sibling = null, a = El.current, U(
          El,
          e ? a & 1 | 2 : a & 1
        ), w && Yt(t, u.treeForkCount), l) : (vl(t), null);
      case 22:
      case 23:
        return ft(t), Qf(), u = t.memoizedState !== null, l !== null ? l.memoizedState !== null !== u && (t.flags |= 8192) : u && (t.flags |= 8192), u ? (a & 536870912) !== 0 && (t.flags & 128) === 0 && (vl(t), t.subtreeFlags & 6 && (t.flags |= 8192)) : vl(t), a = t.updateQueue, a !== null && mn(t, a.retryQueue), a = null, l !== null && l.memoizedState !== null && l.memoizedState.cachePool !== null && (a = l.memoizedState.cachePool.pool), u = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (u = t.memoizedState.cachePool.pool), u !== a && (t.flags |= 2048), l !== null && T(Ca), null;
      case 24:
        return a = null, l !== null && (a = l.memoizedState.cache), t.memoizedState.cache !== a && (t.flags |= 2048), Xt(Tl), vl(t), null;
      case 25:
        return null;
      case 30:
        return null;
    }
    throw Error(d(156, t.tag));
  }
  function Ld(l, t) {
    switch (_f(t), t.tag) {
      case 1:
        return l = t.flags, l & 65536 ? (t.flags = l & -65537 | 128, t) : null;
      case 3:
        return Xt(Tl), rl(), l = t.flags, (l & 65536) !== 0 && (l & 128) === 0 ? (t.flags = l & -65537 | 128, t) : null;
      case 26:
      case 27:
      case 5:
        return Ee(t), null;
      case 31:
        if (t.memoizedState !== null) {
          if (ft(t), t.alternate === null)
            throw Error(d(340));
          Na();
        }
        return l = t.flags, l & 65536 ? (t.flags = l & -65537 | 128, t) : null;
      case 13:
        if (ft(t), l = t.memoizedState, l !== null && l.dehydrated !== null) {
          if (t.alternate === null)
            throw Error(d(340));
          Na();
        }
        return l = t.flags, l & 65536 ? (t.flags = l & -65537 | 128, t) : null;
      case 19:
        return T(El), null;
      case 4:
        return rl(), null;
      case 10:
        return Xt(t.type), null;
      case 22:
      case 23:
        return ft(t), Qf(), l !== null && T(Ca), l = t.flags, l & 65536 ? (t.flags = l & -65537 | 128, t) : null;
      case 24:
        return Xt(Tl), null;
      case 25:
        return null;
      default:
        return null;
    }
  }
  function G0(l, t) {
    switch (_f(t), t.tag) {
      case 3:
        Xt(Tl), rl();
        break;
      case 26:
      case 27:
      case 5:
        Ee(t);
        break;
      case 4:
        rl();
        break;
      case 31:
        t.memoizedState !== null && ft(t);
        break;
      case 13:
        ft(t);
        break;
      case 19:
        T(El);
        break;
      case 10:
        Xt(t.type);
        break;
      case 22:
      case 23:
        ft(t), Qf(), l !== null && T(Ca);
        break;
      case 24:
        Xt(Tl);
    }
  }
  function ae(l, t) {
    try {
      var a = t.updateQueue, u = a !== null ? a.lastEffect : null;
      if (u !== null) {
        var e = u.next;
        a = e;
        do {
          if ((a.tag & l) === l) {
            u = void 0;
            var n = a.create, f = a.inst;
            u = n(), f.destroy = u;
          }
          a = a.next;
        } while (a !== e);
      }
    } catch (c) {
      tl(t, t.return, c);
    }
  }
  function ia(l, t, a) {
    try {
      var u = t.updateQueue, e = u !== null ? u.lastEffect : null;
      if (e !== null) {
        var n = e.next;
        u = n;
        do {
          if ((u.tag & l) === l) {
            var f = u.inst, c = f.destroy;
            if (c !== void 0) {
              f.destroy = void 0, e = t;
              var i = a, o = c;
              try {
                o();
              } catch (S) {
                tl(
                  e,
                  i,
                  S
                );
              }
            }
          }
          u = u.next;
        } while (u !== n);
      }
    } catch (S) {
      tl(t, t.return, S);
    }
  }
  function X0(l) {
    var t = l.updateQueue;
    if (t !== null) {
      var a = l.stateNode;
      try {
        Ds(t, a);
      } catch (u) {
        tl(l, l.return, u);
      }
    }
  }
  function Q0(l, t, a) {
    a.props = Xa(
      l.type,
      l.memoizedProps
    ), a.state = l.memoizedState;
    try {
      a.componentWillUnmount();
    } catch (u) {
      tl(l, t, u);
    }
  }
  function ue(l, t) {
    try {
      var a = l.ref;
      if (a !== null) {
        switch (l.tag) {
          case 26:
          case 27:
          case 5:
            var u = l.stateNode;
            break;
          case 30:
            u = l.stateNode;
            break;
          default:
            u = l.stateNode;
        }
        typeof a == "function" ? l.refCleanup = a(u) : a.current = u;
      }
    } catch (e) {
      tl(l, t, e);
    }
  }
  function pt(l, t) {
    var a = l.ref, u = l.refCleanup;
    if (a !== null)
      if (typeof u == "function")
        try {
          u();
        } catch (e) {
          tl(l, t, e);
        } finally {
          l.refCleanup = null, l = l.alternate, l != null && (l.refCleanup = null);
        }
      else if (typeof a == "function")
        try {
          a(null);
        } catch (e) {
          tl(l, t, e);
        }
      else a.current = null;
  }
  function j0(l) {
    var t = l.type, a = l.memoizedProps, u = l.stateNode;
    try {
      l: switch (t) {
        case "button":
        case "input":
        case "select":
        case "textarea":
          a.autoFocus && u.focus();
          break l;
        case "img":
          a.src ? u.src = a.src : a.srcSet && (u.srcset = a.srcSet);
      }
    } catch (e) {
      tl(l, l.return, e);
    }
  }
  function Sc(l, t, a) {
    try {
      var u = l.stateNode;
      yy(u, l.type, a, t), u[Jl] = t;
    } catch (e) {
      tl(l, l.return, e);
    }
  }
  function Z0(l) {
    return l.tag === 5 || l.tag === 3 || l.tag === 26 || l.tag === 27 && ha(l.type) || l.tag === 4;
  }
  function bc(l) {
    l: for (; ; ) {
      for (; l.sibling === null; ) {
        if (l.return === null || Z0(l.return)) return null;
        l = l.return;
      }
      for (l.sibling.return = l.return, l = l.sibling; l.tag !== 5 && l.tag !== 6 && l.tag !== 18; ) {
        if (l.tag === 27 && ha(l.type) || l.flags & 2 || l.child === null || l.tag === 4) continue l;
        l.child.return = l, l = l.child;
      }
      if (!(l.flags & 2)) return l.stateNode;
    }
  }
  function rc(l, t, a) {
    var u = l.tag;
    if (u === 5 || u === 6)
      l = l.stateNode, t ? (a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a).insertBefore(l, t) : (t = a.nodeType === 9 ? a.body : a.nodeName === "HTML" ? a.ownerDocument.body : a, t.appendChild(l), a = a._reactRootContainer, a != null || t.onclick !== null || (t.onclick = Ct));
    else if (u !== 4 && (u === 27 && ha(l.type) && (a = l.stateNode, t = null), l = l.child, l !== null))
      for (rc(l, t, a), l = l.sibling; l !== null; )
        rc(l, t, a), l = l.sibling;
  }
  function vn(l, t, a) {
    var u = l.tag;
    if (u === 5 || u === 6)
      l = l.stateNode, t ? a.insertBefore(l, t) : a.appendChild(l);
    else if (u !== 4 && (u === 27 && ha(l.type) && (a = l.stateNode), l = l.child, l !== null))
      for (vn(l, t, a), l = l.sibling; l !== null; )
        vn(l, t, a), l = l.sibling;
  }
  function V0(l) {
    var t = l.stateNode, a = l.memoizedProps;
    try {
      for (var u = l.type, e = t.attributes; e.length; )
        t.removeAttributeNode(e[0]);
      Xl(t, u, a), t[ql] = l, t[Jl] = a;
    } catch (n) {
      tl(l, l.return, n);
    }
  }
  var Kt = !1, Ol = !1, Ec = !1, K0 = typeof WeakSet == "function" ? WeakSet : Set, Hl = null;
  function Jd(l, t) {
    if (l = l.containerInfo, Zc = Rn, l = ts(l), yf(l)) {
      if ("selectionStart" in l)
        var a = {
          start: l.selectionStart,
          end: l.selectionEnd
        };
      else
        l: {
          a = (a = l.ownerDocument) && a.defaultView || window;
          var u = a.getSelection && a.getSelection();
          if (u && u.rangeCount !== 0) {
            a = u.anchorNode;
            var e = u.anchorOffset, n = u.focusNode;
            u = u.focusOffset;
            try {
              a.nodeType, n.nodeType;
            } catch {
              a = null;
              break l;
            }
            var f = 0, c = -1, i = -1, o = 0, S = 0, z = l, h = null;
            t: for (; ; ) {
              for (var g; z !== a || e !== 0 && z.nodeType !== 3 || (c = f + e), z !== n || u !== 0 && z.nodeType !== 3 || (i = f + u), z.nodeType === 3 && (f += z.nodeValue.length), (g = z.firstChild) !== null; )
                h = z, z = g;
              for (; ; ) {
                if (z === l) break t;
                if (h === a && ++o === e && (c = f), h === n && ++S === u && (i = f), (g = z.nextSibling) !== null) break;
                z = h, h = z.parentNode;
              }
              z = g;
            }
            a = c === -1 || i === -1 ? null : { start: c, end: i };
          } else a = null;
        }
      a = a || { start: 0, end: 0 };
    } else a = null;
    for (Vc = { focusedElem: l, selectionRange: a }, Rn = !1, Hl = t; Hl !== null; )
      if (t = Hl, l = t.child, (t.subtreeFlags & 1028) !== 0 && l !== null)
        l.return = t, Hl = l;
      else
        for (; Hl !== null; ) {
          switch (t = Hl, n = t.alternate, l = t.flags, t.tag) {
            case 0:
              if ((l & 4) !== 0 && (l = t.updateQueue, l = l !== null ? l.events : null, l !== null))
                for (a = 0; a < l.length; a++)
                  e = l[a], e.ref.impl = e.nextImpl;
              break;
            case 11:
            case 15:
              break;
            case 1:
              if ((l & 1024) !== 0 && n !== null) {
                l = void 0, a = t, e = n.memoizedProps, n = n.memoizedState, u = a.stateNode;
                try {
                  var D = Xa(
                    a.type,
                    e
                  );
                  l = u.getSnapshotBeforeUpdate(
                    D,
                    n
                  ), u.__reactInternalSnapshotBeforeUpdate = l;
                } catch (B) {
                  tl(
                    a,
                    a.return,
                    B
                  );
                }
              }
              break;
            case 3:
              if ((l & 1024) !== 0) {
                if (l = t.stateNode.containerInfo, a = l.nodeType, a === 9)
                  Lc(l);
                else if (a === 1)
                  switch (l.nodeName) {
                    case "HEAD":
                    case "HTML":
                    case "BODY":
                      Lc(l);
                      break;
                    default:
                      l.textContent = "";
                  }
              }
              break;
            case 5:
            case 26:
            case 27:
            case 6:
            case 4:
            case 17:
              break;
            default:
              if ((l & 1024) !== 0) throw Error(d(163));
          }
          if (l = t.sibling, l !== null) {
            l.return = t.return, Hl = l;
            break;
          }
          Hl = t.return;
        }
  }
  function x0(l, t, a) {
    var u = a.flags;
    switch (a.tag) {
      case 0:
      case 11:
      case 15:
        Lt(l, a), u & 4 && ae(5, a);
        break;
      case 1:
        if (Lt(l, a), u & 4)
          if (l = a.stateNode, t === null)
            try {
              l.componentDidMount();
            } catch (f) {
              tl(a, a.return, f);
            }
          else {
            var e = Xa(
              a.type,
              t.memoizedProps
            );
            t = t.memoizedState;
            try {
              l.componentDidUpdate(
                e,
                t,
                l.__reactInternalSnapshotBeforeUpdate
              );
            } catch (f) {
              tl(
                a,
                a.return,
                f
              );
            }
          }
        u & 64 && X0(a), u & 512 && ue(a, a.return);
        break;
      case 3:
        if (Lt(l, a), u & 64 && (l = a.updateQueue, l !== null)) {
          if (t = null, a.child !== null)
            switch (a.child.tag) {
              case 27:
              case 5:
                t = a.child.stateNode;
                break;
              case 1:
                t = a.child.stateNode;
            }
          try {
            Ds(l, t);
          } catch (f) {
            tl(a, a.return, f);
          }
        }
        break;
      case 27:
        t === null && u & 4 && V0(a);
      case 26:
      case 5:
        Lt(l, a), t === null && u & 4 && j0(a), u & 512 && ue(a, a.return);
        break;
      case 12:
        Lt(l, a);
        break;
      case 31:
        Lt(l, a), u & 4 && w0(l, a);
        break;
      case 13:
        Lt(l, a), u & 4 && W0(l, a), u & 64 && (l = a.memoizedState, l !== null && (l = l.dehydrated, l !== null && (a = ty.bind(
          null,
          a
        ), zy(l, a))));
        break;
      case 22:
        if (u = a.memoizedState !== null || Kt, !u) {
          t = t !== null && t.memoizedState !== null || Ol, e = Kt;
          var n = Ol;
          Kt = u, (Ol = t) && !n ? Jt(
            l,
            a,
            (a.subtreeFlags & 8772) !== 0
          ) : Lt(l, a), Kt = e, Ol = n;
        }
        break;
      case 30:
        break;
      default:
        Lt(l, a);
    }
  }
  function L0(l) {
    var t = l.alternate;
    t !== null && (l.alternate = null, L0(t)), l.child = null, l.deletions = null, l.sibling = null, l.tag === 5 && (t = l.stateNode, t !== null && $n(t)), l.stateNode = null, l.return = null, l.dependencies = null, l.memoizedProps = null, l.memoizedState = null, l.pendingProps = null, l.stateNode = null, l.updateQueue = null;
  }
  var dl = null, Wl = !1;
  function xt(l, t, a) {
    for (a = a.child; a !== null; )
      J0(l, t, a), a = a.sibling;
  }
  function J0(l, t, a) {
    if (tt && typeof tt.onCommitFiberUnmount == "function")
      try {
        tt.onCommitFiberUnmount(Uu, a);
      } catch {
      }
    switch (a.tag) {
      case 26:
        Ol || pt(a, t), xt(
          l,
          t,
          a
        ), a.memoizedState ? a.memoizedState.count-- : a.stateNode && (a = a.stateNode, a.parentNode.removeChild(a));
        break;
      case 27:
        Ol || pt(a, t);
        var u = dl, e = Wl;
        ha(a.type) && (dl = a.stateNode, Wl = !1), xt(
          l,
          t,
          a
        ), de(a.stateNode), dl = u, Wl = e;
        break;
      case 5:
        Ol || pt(a, t);
      case 6:
        if (u = dl, e = Wl, dl = null, xt(
          l,
          t,
          a
        ), dl = u, Wl = e, dl !== null)
          if (Wl)
            try {
              (dl.nodeType === 9 ? dl.body : dl.nodeName === "HTML" ? dl.ownerDocument.body : dl).removeChild(a.stateNode);
            } catch (n) {
              tl(
                a,
                t,
                n
              );
            }
          else
            try {
              dl.removeChild(a.stateNode);
            } catch (n) {
              tl(
                a,
                t,
                n
              );
            }
        break;
      case 18:
        dl !== null && (Wl ? (l = dl, Xm(
          l.nodeType === 9 ? l.body : l.nodeName === "HTML" ? l.ownerDocument.body : l,
          a.stateNode
        ), _u(l)) : Xm(dl, a.stateNode));
        break;
      case 4:
        u = dl, e = Wl, dl = a.stateNode.containerInfo, Wl = !0, xt(
          l,
          t,
          a
        ), dl = u, Wl = e;
        break;
      case 0:
      case 11:
      case 14:
      case 15:
        ia(2, a, t), Ol || ia(4, a, t), xt(
          l,
          t,
          a
        );
        break;
      case 1:
        Ol || (pt(a, t), u = a.stateNode, typeof u.componentWillUnmount == "function" && Q0(
          a,
          t,
          u
        )), xt(
          l,
          t,
          a
        );
        break;
      case 21:
        xt(
          l,
          t,
          a
        );
        break;
      case 22:
        Ol = (u = Ol) || a.memoizedState !== null, xt(
          l,
          t,
          a
        ), Ol = u;
        break;
      default:
        xt(
          l,
          t,
          a
        );
    }
  }
  function w0(l, t) {
    if (t.memoizedState === null && (l = t.alternate, l !== null && (l = l.memoizedState, l !== null))) {
      l = l.dehydrated;
      try {
        _u(l);
      } catch (a) {
        tl(t, t.return, a);
      }
    }
  }
  function W0(l, t) {
    if (t.memoizedState === null && (l = t.alternate, l !== null && (l = l.memoizedState, l !== null && (l = l.dehydrated, l !== null))))
      try {
        _u(l);
      } catch (a) {
        tl(t, t.return, a);
      }
  }
  function wd(l) {
    switch (l.tag) {
      case 31:
      case 13:
      case 19:
        var t = l.stateNode;
        return t === null && (t = l.stateNode = new K0()), t;
      case 22:
        return l = l.stateNode, t = l._retryCache, t === null && (t = l._retryCache = new K0()), t;
      default:
        throw Error(d(435, l.tag));
    }
  }
  function dn(l, t) {
    var a = wd(l);
    t.forEach(function(u) {
      if (!a.has(u)) {
        a.add(u);
        var e = ay.bind(null, l, u);
        u.then(e, e);
      }
    });
  }
  function $l(l, t) {
    var a = t.deletions;
    if (a !== null)
      for (var u = 0; u < a.length; u++) {
        var e = a[u], n = l, f = t, c = f;
        l: for (; c !== null; ) {
          switch (c.tag) {
            case 27:
              if (ha(c.type)) {
                dl = c.stateNode, Wl = !1;
                break l;
              }
              break;
            case 5:
              dl = c.stateNode, Wl = !1;
              break l;
            case 3:
            case 4:
              dl = c.stateNode.containerInfo, Wl = !0;
              break l;
          }
          c = c.return;
        }
        if (dl === null) throw Error(d(160));
        J0(n, f, e), dl = null, Wl = !1, n = e.alternate, n !== null && (n.return = null), e.return = null;
      }
    if (t.subtreeFlags & 13886)
      for (t = t.child; t !== null; )
        $0(t, l), t = t.sibling;
  }
  var _t = null;
  function $0(l, t) {
    var a = l.alternate, u = l.flags;
    switch (l.tag) {
      case 0:
      case 11:
      case 14:
      case 15:
        $l(t, l), kl(l), u & 4 && (ia(3, l, l.return), ae(3, l), ia(5, l, l.return));
        break;
      case 1:
        $l(t, l), kl(l), u & 512 && (Ol || a === null || pt(a, a.return)), u & 64 && Kt && (l = l.updateQueue, l !== null && (u = l.callbacks, u !== null && (a = l.shared.hiddenCallbacks, l.shared.hiddenCallbacks = a === null ? u : a.concat(u))));
        break;
      case 26:
        var e = _t;
        if ($l(t, l), kl(l), u & 512 && (Ol || a === null || pt(a, a.return)), u & 4) {
          var n = a !== null ? a.memoizedState : null;
          if (u = l.memoizedState, a === null)
            if (u === null)
              if (l.stateNode === null) {
                l: {
                  u = l.type, a = l.memoizedProps, e = e.ownerDocument || e;
                  t: switch (u) {
                    case "title":
                      n = e.getElementsByTagName("title")[0], (!n || n[Nu] || n[ql] || n.namespaceURI === "http://www.w3.org/2000/svg" || n.hasAttribute("itemprop")) && (n = e.createElement(u), e.head.insertBefore(
                        n,
                        e.querySelector("head > title")
                      )), Xl(n, u, a), n[ql] = l, Nl(n), u = n;
                      break l;
                    case "link":
                      var f = $m(
                        "link",
                        "href",
                        e
                      ).get(u + (a.href || ""));
                      if (f) {
                        for (var c = 0; c < f.length; c++)
                          if (n = f[c], n.getAttribute("href") === (a.href == null || a.href === "" ? null : a.href) && n.getAttribute("rel") === (a.rel == null ? null : a.rel) && n.getAttribute("title") === (a.title == null ? null : a.title) && n.getAttribute("crossorigin") === (a.crossOrigin == null ? null : a.crossOrigin)) {
                            f.splice(c, 1);
                            break t;
                          }
                      }
                      n = e.createElement(u), Xl(n, u, a), e.head.appendChild(n);
                      break;
                    case "meta":
                      if (f = $m(
                        "meta",
                        "content",
                        e
                      ).get(u + (a.content || ""))) {
                        for (c = 0; c < f.length; c++)
                          if (n = f[c], n.getAttribute("content") === (a.content == null ? null : "" + a.content) && n.getAttribute("name") === (a.name == null ? null : a.name) && n.getAttribute("property") === (a.property == null ? null : a.property) && n.getAttribute("http-equiv") === (a.httpEquiv == null ? null : a.httpEquiv) && n.getAttribute("charset") === (a.charSet == null ? null : a.charSet)) {
                            f.splice(c, 1);
                            break t;
                          }
                      }
                      n = e.createElement(u), Xl(n, u, a), e.head.appendChild(n);
                      break;
                    default:
                      throw Error(d(468, u));
                  }
                  n[ql] = l, Nl(n), u = n;
                }
                l.stateNode = u;
              } else
                km(
                  e,
                  l.type,
                  l.stateNode
                );
            else
              l.stateNode = Wm(
                e,
                u,
                l.memoizedProps
              );
          else
            n !== u ? (n === null ? a.stateNode !== null && (a = a.stateNode, a.parentNode.removeChild(a)) : n.count--, u === null ? km(
              e,
              l.type,
              l.stateNode
            ) : Wm(
              e,
              u,
              l.memoizedProps
            )) : u === null && l.stateNode !== null && Sc(
              l,
              l.memoizedProps,
              a.memoizedProps
            );
        }
        break;
      case 27:
        $l(t, l), kl(l), u & 512 && (Ol || a === null || pt(a, a.return)), a !== null && u & 4 && Sc(
          l,
          l.memoizedProps,
          a.memoizedProps
        );
        break;
      case 5:
        if ($l(t, l), kl(l), u & 512 && (Ol || a === null || pt(a, a.return)), l.flags & 32) {
          e = l.stateNode;
          try {
            wa(e, "");
          } catch (D) {
            tl(l, l.return, D);
          }
        }
        u & 4 && l.stateNode != null && (e = l.memoizedProps, Sc(
          l,
          e,
          a !== null ? a.memoizedProps : e
        )), u & 1024 && (Ec = !0);
        break;
      case 6:
        if ($l(t, l), kl(l), u & 4) {
          if (l.stateNode === null)
            throw Error(d(162));
          u = l.memoizedProps, a = l.stateNode;
          try {
            a.nodeValue = u;
          } catch (D) {
            tl(l, l.return, D);
          }
        }
        break;
      case 3:
        if (Dn = null, e = _t, _t = Mn(t.containerInfo), $l(t, l), _t = e, kl(l), u & 4 && a !== null && a.memoizedState.isDehydrated)
          try {
            _u(t.containerInfo);
          } catch (D) {
            tl(l, l.return, D);
          }
        Ec && (Ec = !1, k0(l));
        break;
      case 4:
        u = _t, _t = Mn(
          l.stateNode.containerInfo
        ), $l(t, l), kl(l), _t = u;
        break;
      case 12:
        $l(t, l), kl(l);
        break;
      case 31:
        $l(t, l), kl(l), u & 4 && (u = l.updateQueue, u !== null && (l.updateQueue = null, dn(l, u)));
        break;
      case 13:
        $l(t, l), kl(l), l.child.flags & 8192 && l.memoizedState !== null != (a !== null && a.memoizedState !== null) && (on = lt()), u & 4 && (u = l.updateQueue, u !== null && (l.updateQueue = null, dn(l, u)));
        break;
      case 22:
        e = l.memoizedState !== null;
        var i = a !== null && a.memoizedState !== null, o = Kt, S = Ol;
        if (Kt = o || e, Ol = S || i, $l(t, l), Ol = S, Kt = o, kl(l), u & 8192)
          l: for (t = l.stateNode, t._visibility = e ? t._visibility & -2 : t._visibility | 1, e && (a === null || i || Kt || Ol || Qa(l)), a = null, t = l; ; ) {
            if (t.tag === 5 || t.tag === 26) {
              if (a === null) {
                i = a = t;
                try {
                  if (n = i.stateNode, e)
                    f = n.style, typeof f.setProperty == "function" ? f.setProperty("display", "none", "important") : f.display = "none";
                  else {
                    c = i.stateNode;
                    var z = i.memoizedProps.style, h = z != null && z.hasOwnProperty("display") ? z.display : null;
                    c.style.display = h == null || typeof h == "boolean" ? "" : ("" + h).trim();
                  }
                } catch (D) {
                  tl(i, i.return, D);
                }
              }
            } else if (t.tag === 6) {
              if (a === null) {
                i = t;
                try {
                  i.stateNode.nodeValue = e ? "" : i.memoizedProps;
                } catch (D) {
                  tl(i, i.return, D);
                }
              }
            } else if (t.tag === 18) {
              if (a === null) {
                i = t;
                try {
                  var g = i.stateNode;
                  e ? Qm(g, !0) : Qm(i.stateNode, !1);
                } catch (D) {
                  tl(i, i.return, D);
                }
              }
            } else if ((t.tag !== 22 && t.tag !== 23 || t.memoizedState === null || t === l) && t.child !== null) {
              t.child.return = t, t = t.child;
              continue;
            }
            if (t === l) break l;
            for (; t.sibling === null; ) {
              if (t.return === null || t.return === l) break l;
              a === t && (a = null), t = t.return;
            }
            a === t && (a = null), t.sibling.return = t.return, t = t.sibling;
          }
        u & 4 && (u = l.updateQueue, u !== null && (a = u.retryQueue, a !== null && (u.retryQueue = null, dn(l, a))));
        break;
      case 19:
        $l(t, l), kl(l), u & 4 && (u = l.updateQueue, u !== null && (l.updateQueue = null, dn(l, u)));
        break;
      case 30:
        break;
      case 21:
        break;
      default:
        $l(t, l), kl(l);
    }
  }
  function kl(l) {
    var t = l.flags;
    if (t & 2) {
      try {
        for (var a, u = l.return; u !== null; ) {
          if (Z0(u)) {
            a = u;
            break;
          }
          u = u.return;
        }
        if (a == null) throw Error(d(160));
        switch (a.tag) {
          case 27:
            var e = a.stateNode, n = bc(l);
            vn(l, n, e);
            break;
          case 5:
            var f = a.stateNode;
            a.flags & 32 && (wa(f, ""), a.flags &= -33);
            var c = bc(l);
            vn(l, c, f);
            break;
          case 3:
          case 4:
            var i = a.stateNode.containerInfo, o = bc(l);
            rc(
              l,
              o,
              i
            );
            break;
          default:
            throw Error(d(161));
        }
      } catch (S) {
        tl(l, l.return, S);
      }
      l.flags &= -3;
    }
    t & 4096 && (l.flags &= -4097);
  }
  function k0(l) {
    if (l.subtreeFlags & 1024)
      for (l = l.child; l !== null; ) {
        var t = l;
        k0(t), t.tag === 5 && t.flags & 1024 && t.stateNode.reset(), l = l.sibling;
      }
  }
  function Lt(l, t) {
    if (t.subtreeFlags & 8772)
      for (t = t.child; t !== null; )
        x0(l, t.alternate, t), t = t.sibling;
  }
  function Qa(l) {
    for (l = l.child; l !== null; ) {
      var t = l;
      switch (t.tag) {
        case 0:
        case 11:
        case 14:
        case 15:
          ia(4, t, t.return), Qa(t);
          break;
        case 1:
          pt(t, t.return);
          var a = t.stateNode;
          typeof a.componentWillUnmount == "function" && Q0(
            t,
            t.return,
            a
          ), Qa(t);
          break;
        case 27:
          de(t.stateNode);
        case 26:
        case 5:
          pt(t, t.return), Qa(t);
          break;
        case 22:
          t.memoizedState === null && Qa(t);
          break;
        case 30:
          Qa(t);
          break;
        default:
          Qa(t);
      }
      l = l.sibling;
    }
  }
  function Jt(l, t, a) {
    for (a = a && (t.subtreeFlags & 8772) !== 0, t = t.child; t !== null; ) {
      var u = t.alternate, e = l, n = t, f = n.flags;
      switch (n.tag) {
        case 0:
        case 11:
        case 15:
          Jt(
            e,
            n,
            a
          ), ae(4, n);
          break;
        case 1:
          if (Jt(
            e,
            n,
            a
          ), u = n, e = u.stateNode, typeof e.componentDidMount == "function")
            try {
              e.componentDidMount();
            } catch (o) {
              tl(u, u.return, o);
            }
          if (u = n, e = u.updateQueue, e !== null) {
            var c = u.stateNode;
            try {
              var i = e.shared.hiddenCallbacks;
              if (i !== null)
                for (e.shared.hiddenCallbacks = null, e = 0; e < i.length; e++)
                  Us(i[e], c);
            } catch (o) {
              tl(u, u.return, o);
            }
          }
          a && f & 64 && X0(n), ue(n, n.return);
          break;
        case 27:
          V0(n);
        case 26:
        case 5:
          Jt(
            e,
            n,
            a
          ), a && u === null && f & 4 && j0(n), ue(n, n.return);
          break;
        case 12:
          Jt(
            e,
            n,
            a
          );
          break;
        case 31:
          Jt(
            e,
            n,
            a
          ), a && f & 4 && w0(e, n);
          break;
        case 13:
          Jt(
            e,
            n,
            a
          ), a && f & 4 && W0(e, n);
          break;
        case 22:
          n.memoizedState === null && Jt(
            e,
            n,
            a
          ), ue(n, n.return);
          break;
        case 30:
          break;
        default:
          Jt(
            e,
            n,
            a
          );
      }
      t = t.sibling;
    }
  }
  function zc(l, t) {
    var a = null;
    l !== null && l.memoizedState !== null && l.memoizedState.cachePool !== null && (a = l.memoizedState.cachePool.pool), l = null, t.memoizedState !== null && t.memoizedState.cachePool !== null && (l = t.memoizedState.cachePool.pool), l !== a && (l != null && l.refCount++, a != null && Ku(a));
  }
  function Tc(l, t) {
    l = null, t.alternate !== null && (l = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== l && (t.refCount++, l != null && Ku(l));
  }
  function Ot(l, t, a, u) {
    if (t.subtreeFlags & 10256)
      for (t = t.child; t !== null; )
        F0(
          l,
          t,
          a,
          u
        ), t = t.sibling;
  }
  function F0(l, t, a, u) {
    var e = t.flags;
    switch (t.tag) {
      case 0:
      case 11:
      case 15:
        Ot(
          l,
          t,
          a,
          u
        ), e & 2048 && ae(9, t);
        break;
      case 1:
        Ot(
          l,
          t,
          a,
          u
        );
        break;
      case 3:
        Ot(
          l,
          t,
          a,
          u
        ), e & 2048 && (l = null, t.alternate !== null && (l = t.alternate.memoizedState.cache), t = t.memoizedState.cache, t !== l && (t.refCount++, l != null && Ku(l)));
        break;
      case 12:
        if (e & 2048) {
          Ot(
            l,
            t,
            a,
            u
          ), l = t.stateNode;
          try {
            var n = t.memoizedProps, f = n.id, c = n.onPostCommit;
            typeof c == "function" && c(
              f,
              t.alternate === null ? "mount" : "update",
              l.passiveEffectDuration,
              -0
            );
          } catch (i) {
            tl(t, t.return, i);
          }
        } else
          Ot(
            l,
            t,
            a,
            u
          );
        break;
      case 31:
        Ot(
          l,
          t,
          a,
          u
        );
        break;
      case 13:
        Ot(
          l,
          t,
          a,
          u
        );
        break;
      case 23:
        break;
      case 22:
        n = t.stateNode, f = t.alternate, t.memoizedState !== null ? n._visibility & 2 ? Ot(
          l,
          t,
          a,
          u
        ) : ee(l, t) : n._visibility & 2 ? Ot(
          l,
          t,
          a,
          u
        ) : (n._visibility |= 2, yu(
          l,
          t,
          a,
          u,
          (t.subtreeFlags & 10256) !== 0 || !1
        )), e & 2048 && zc(f, t);
        break;
      case 24:
        Ot(
          l,
          t,
          a,
          u
        ), e & 2048 && Tc(t.alternate, t);
        break;
      default:
        Ot(
          l,
          t,
          a,
          u
        );
    }
  }
  function yu(l, t, a, u, e) {
    for (e = e && ((t.subtreeFlags & 10256) !== 0 || !1), t = t.child; t !== null; ) {
      var n = l, f = t, c = a, i = u, o = f.flags;
      switch (f.tag) {
        case 0:
        case 11:
        case 15:
          yu(
            n,
            f,
            c,
            i,
            e
          ), ae(8, f);
          break;
        case 23:
          break;
        case 22:
          var S = f.stateNode;
          f.memoizedState !== null ? S._visibility & 2 ? yu(
            n,
            f,
            c,
            i,
            e
          ) : ee(
            n,
            f
          ) : (S._visibility |= 2, yu(
            n,
            f,
            c,
            i,
            e
          )), e && o & 2048 && zc(
            f.alternate,
            f
          );
          break;
        case 24:
          yu(
            n,
            f,
            c,
            i,
            e
          ), e && o & 2048 && Tc(f.alternate, f);
          break;
        default:
          yu(
            n,
            f,
            c,
            i,
            e
          );
      }
      t = t.sibling;
    }
  }
  function ee(l, t) {
    if (t.subtreeFlags & 10256)
      for (t = t.child; t !== null; ) {
        var a = l, u = t, e = u.flags;
        switch (u.tag) {
          case 22:
            ee(a, u), e & 2048 && zc(
              u.alternate,
              u
            );
            break;
          case 24:
            ee(a, u), e & 2048 && Tc(u.alternate, u);
            break;
          default:
            ee(a, u);
        }
        t = t.sibling;
      }
  }
  var ne = 8192;
  function ou(l, t, a) {
    if (l.subtreeFlags & ne)
      for (l = l.child; l !== null; )
        I0(
          l,
          t,
          a
        ), l = l.sibling;
  }
  function I0(l, t, a) {
    switch (l.tag) {
      case 26:
        ou(
          l,
          t,
          a
        ), l.flags & ne && l.memoizedState !== null && Cy(
          a,
          _t,
          l.memoizedState,
          l.memoizedProps
        );
        break;
      case 5:
        ou(
          l,
          t,
          a
        );
        break;
      case 3:
      case 4:
        var u = _t;
        _t = Mn(l.stateNode.containerInfo), ou(
          l,
          t,
          a
        ), _t = u;
        break;
      case 22:
        l.memoizedState === null && (u = l.alternate, u !== null && u.memoizedState !== null ? (u = ne, ne = 16777216, ou(
          l,
          t,
          a
        ), ne = u) : ou(
          l,
          t,
          a
        ));
        break;
      default:
        ou(
          l,
          t,
          a
        );
    }
  }
  function P0(l) {
    var t = l.alternate;
    if (t !== null && (l = t.child, l !== null)) {
      t.child = null;
      do
        t = l.sibling, l.sibling = null, l = t;
      while (l !== null);
    }
  }
  function fe(l) {
    var t = l.deletions;
    if ((l.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var u = t[a];
          Hl = u, tm(
            u,
            l
          );
        }
      P0(l);
    }
    if (l.subtreeFlags & 10256)
      for (l = l.child; l !== null; )
        lm(l), l = l.sibling;
  }
  function lm(l) {
    switch (l.tag) {
      case 0:
      case 11:
      case 15:
        fe(l), l.flags & 2048 && ia(9, l, l.return);
        break;
      case 3:
        fe(l);
        break;
      case 12:
        fe(l);
        break;
      case 22:
        var t = l.stateNode;
        l.memoizedState !== null && t._visibility & 2 && (l.return === null || l.return.tag !== 13) ? (t._visibility &= -3, yn(l)) : fe(l);
        break;
      default:
        fe(l);
    }
  }
  function yn(l) {
    var t = l.deletions;
    if ((l.flags & 16) !== 0) {
      if (t !== null)
        for (var a = 0; a < t.length; a++) {
          var u = t[a];
          Hl = u, tm(
            u,
            l
          );
        }
      P0(l);
    }
    for (l = l.child; l !== null; ) {
      switch (t = l, t.tag) {
        case 0:
        case 11:
        case 15:
          ia(8, t, t.return), yn(t);
          break;
        case 22:
          a = t.stateNode, a._visibility & 2 && (a._visibility &= -3, yn(t));
          break;
        default:
          yn(t);
      }
      l = l.sibling;
    }
  }
  function tm(l, t) {
    for (; Hl !== null; ) {
      var a = Hl;
      switch (a.tag) {
        case 0:
        case 11:
        case 15:
          ia(8, a, t);
          break;
        case 23:
        case 22:
          if (a.memoizedState !== null && a.memoizedState.cachePool !== null) {
            var u = a.memoizedState.cachePool.pool;
            u != null && u.refCount++;
          }
          break;
        case 24:
          Ku(a.memoizedState.cache);
      }
      if (u = a.child, u !== null) u.return = a, Hl = u;
      else
        l: for (a = l; Hl !== null; ) {
          u = Hl;
          var e = u.sibling, n = u.return;
          if (L0(u), u === a) {
            Hl = null;
            break l;
          }
          if (e !== null) {
            e.return = n, Hl = e;
            break l;
          }
          Hl = n;
        }
    }
  }
  var Wd = {
    getCacheForType: function(l) {
      var t = Yl(Tl), a = t.data.get(l);
      return a === void 0 && (a = l(), t.data.set(l, a)), a;
    },
    cacheSignal: function() {
      return Yl(Tl).controller.signal;
    }
  }, $d = typeof WeakMap == "function" ? WeakMap : Map, I = 0, cl = null, K = null, L = 0, ll = 0, ct = null, sa = !1, hu = !1, Ac = !1, wt = 0, hl = 0, ma = 0, ja = 0, _c = 0, it = 0, gu = 0, ce = null, Fl = null, Oc = !1, on = 0, am = 0, hn = 1 / 0, gn = null, va = null, Ul = 0, da = null, Su = null, Wt = 0, Mc = 0, Uc = null, um = null, ie = 0, Dc = null;
  function st() {
    return (I & 2) !== 0 && L !== 0 ? L & -L : r.T !== null ? qc() : ri();
  }
  function em() {
    if (it === 0)
      if ((L & 536870912) === 0 || w) {
        var l = Ae;
        Ae <<= 1, (Ae & 3932160) === 0 && (Ae = 262144), it = l;
      } else it = 536870912;
    return l = nt.current, l !== null && (l.flags |= 32), it;
  }
  function Il(l, t, a) {
    (l === cl && (ll === 2 || ll === 9) || l.cancelPendingCommit !== null) && (bu(l, 0), ya(
      l,
      L,
      it,
      !1
    )), pu(l, a), ((I & 2) === 0 || l !== cl) && (l === cl && ((I & 2) === 0 && (ja |= a), hl === 4 && ya(
      l,
      L,
      it,
      !1
    )), Nt(l));
  }
  function nm(l, t, a) {
    if ((I & 6) !== 0) throw Error(d(327));
    var u = !a && (t & 127) === 0 && (t & l.expiredLanes) === 0 || Du(l, t), e = u ? Id(l, t) : Nc(l, t, !0), n = u;
    do {
      if (e === 0) {
        hu && !u && ya(l, t, 0, !1);
        break;
      } else {
        if (a = l.current.alternate, n && !kd(a)) {
          e = Nc(l, t, !1), n = !1;
          continue;
        }
        if (e === 2) {
          if (n = t, l.errorRecoveryDisabledLanes & n)
            var f = 0;
          else
            f = l.pendingLanes & -536870913, f = f !== 0 ? f : f & 536870912 ? 536870912 : 0;
          if (f !== 0) {
            t = f;
            l: {
              var c = l;
              e = ce;
              var i = c.current.memoizedState.isDehydrated;
              if (i && (bu(c, f).flags |= 256), f = Nc(
                c,
                f,
                !1
              ), f !== 2) {
                if (Ac && !i) {
                  c.errorRecoveryDisabledLanes |= n, ja |= n, e = 4;
                  break l;
                }
                n = Fl, Fl = e, n !== null && (Fl === null ? Fl = n : Fl.push.apply(
                  Fl,
                  n
                ));
              }
              e = f;
            }
            if (n = !1, e !== 2) continue;
          }
        }
        if (e === 1) {
          bu(l, 0), ya(l, t, 0, !0);
          break;
        }
        l: {
          switch (u = l, n = e, n) {
            case 0:
            case 1:
              throw Error(d(345));
            case 4:
              if ((t & 4194048) !== t) break;
            case 6:
              ya(
                u,
                t,
                it,
                !sa
              );
              break l;
            case 2:
              Fl = null;
              break;
            case 3:
            case 5:
              break;
            default:
              throw Error(d(329));
          }
          if ((t & 62914560) === t && (e = on + 300 - lt(), 10 < e)) {
            if (ya(
              u,
              t,
              it,
              !sa
            ), Oe(u, 0, !0) !== 0) break l;
            Wt = t, u.timeoutHandle = Ym(
              fm.bind(
                null,
                u,
                a,
                Fl,
                gn,
                Oc,
                t,
                it,
                ja,
                gu,
                sa,
                n,
                "Throttled",
                -0,
                0
              ),
              e
            );
            break l;
          }
          fm(
            u,
            a,
            Fl,
            gn,
            Oc,
            t,
            it,
            ja,
            gu,
            sa,
            n,
            null,
            -0,
            0
          );
        }
      }
      break;
    } while (!0);
    Nt(l);
  }
  function fm(l, t, a, u, e, n, f, c, i, o, S, z, h, g) {
    if (l.timeoutHandle = -1, z = t.subtreeFlags, z & 8192 || (z & 16785408) === 16785408) {
      z = {
        stylesheets: null,
        count: 0,
        imgCount: 0,
        imgBytes: 0,
        suspenseyImages: [],
        waitingForImages: !0,
        waitingForViewTransition: !1,
        unsuspend: Ct
      }, I0(
        t,
        n,
        z
      );
      var D = (n & 62914560) === n ? on - lt() : (n & 4194048) === n ? am - lt() : 0;
      if (D = qy(
        z,
        D
      ), D !== null) {
        Wt = n, l.cancelPendingCommit = D(
          om.bind(
            null,
            l,
            t,
            n,
            a,
            u,
            e,
            f,
            c,
            i,
            S,
            z,
            null,
            h,
            g
          )
        ), ya(l, n, f, !o);
        return;
      }
    }
    om(
      l,
      t,
      n,
      a,
      u,
      e,
      f,
      c,
      i
    );
  }
  function kd(l) {
    for (var t = l; ; ) {
      var a = t.tag;
      if ((a === 0 || a === 11 || a === 15) && t.flags & 16384 && (a = t.updateQueue, a !== null && (a = a.stores, a !== null)))
        for (var u = 0; u < a.length; u++) {
          var e = a[u], n = e.getSnapshot;
          e = e.value;
          try {
            if (!ut(n(), e)) return !1;
          } catch {
            return !1;
          }
        }
      if (a = t.child, t.subtreeFlags & 16384 && a !== null)
        a.return = t, t = a;
      else {
        if (t === l) break;
        for (; t.sibling === null; ) {
          if (t.return === null || t.return === l) return !0;
          t = t.return;
        }
        t.sibling.return = t.return, t = t.sibling;
      }
    }
    return !0;
  }
  function ya(l, t, a, u) {
    t &= ~_c, t &= ~ja, l.suspendedLanes |= t, l.pingedLanes &= ~t, u && (l.warmLanes |= t), u = l.expirationTimes;
    for (var e = t; 0 < e; ) {
      var n = 31 - at(e), f = 1 << n;
      u[n] = -1, e &= ~f;
    }
    a !== 0 && gi(l, a, t);
  }
  function Sn() {
    return (I & 6) === 0 ? (se(0), !1) : !0;
  }
  function pc() {
    if (K !== null) {
      if (ll === 0)
        var l = K.return;
      else
        l = K, Gt = Ha = null, Lf(l), iu = null, Lu = 0, l = K;
      for (; l !== null; )
        G0(l.alternate, l), l = l.return;
      K = null;
    }
  }
  function bu(l, t) {
    var a = l.timeoutHandle;
    a !== -1 && (l.timeoutHandle = -1, gy(a)), a = l.cancelPendingCommit, a !== null && (l.cancelPendingCommit = null, a()), Wt = 0, pc(), cl = l, K = a = Bt(l.current, null), L = t, ll = 0, ct = null, sa = !1, hu = Du(l, t), Ac = !1, gu = it = _c = ja = ma = hl = 0, Fl = ce = null, Oc = !1, (t & 8) !== 0 && (t |= t & 32);
    var u = l.entangledLanes;
    if (u !== 0)
      for (l = l.entanglements, u &= t; 0 < u; ) {
        var e = 31 - at(u), n = 1 << e;
        t |= l[e], u &= ~n;
      }
    return wt = t, Ge(), a;
  }
  function cm(l, t) {
    Q = null, r.H = Pu, t === cu || t === Le ? (t = As(), ll = 3) : t === Cf ? (t = As(), ll = 4) : ll = t === cc ? 8 : t !== null && typeof t == "object" && typeof t.then == "function" ? 6 : 1, ct = t, K === null && (hl = 1, nn(
      l,
      ot(t, l.current)
    ));
  }
  function im() {
    var l = nt.current;
    return l === null ? !0 : (L & 4194048) === L ? bt === null : (L & 62914560) === L || (L & 536870912) !== 0 ? l === bt : !1;
  }
  function sm() {
    var l = r.H;
    return r.H = Pu, l === null ? Pu : l;
  }
  function mm() {
    var l = r.A;
    return r.A = Wd, l;
  }
  function bn() {
    hl = 4, sa || (L & 4194048) !== L && nt.current !== null || (hu = !0), (ma & 134217727) === 0 && (ja & 134217727) === 0 || cl === null || ya(
      cl,
      L,
      it,
      !1
    );
  }
  function Nc(l, t, a) {
    var u = I;
    I |= 2;
    var e = sm(), n = mm();
    (cl !== l || L !== t) && (gn = null, bu(l, t)), t = !1;
    var f = hl;
    l: do
      try {
        if (ll !== 0 && K !== null) {
          var c = K, i = ct;
          switch (ll) {
            case 8:
              pc(), f = 6;
              break l;
            case 3:
            case 2:
            case 9:
            case 6:
              nt.current === null && (t = !0);
              var o = ll;
              if (ll = 0, ct = null, ru(l, c, i, o), a && hu) {
                f = 0;
                break l;
              }
              break;
            default:
              o = ll, ll = 0, ct = null, ru(l, c, i, o);
          }
        }
        Fd(), f = hl;
        break;
      } catch (S) {
        cm(l, S);
      }
    while (!0);
    return t && l.shellSuspendCounter++, Gt = Ha = null, I = u, r.H = e, r.A = n, K === null && (cl = null, L = 0, Ge()), f;
  }
  function Fd() {
    for (; K !== null; ) vm(K);
  }
  function Id(l, t) {
    var a = I;
    I |= 2;
    var u = sm(), e = mm();
    cl !== l || L !== t ? (gn = null, hn = lt() + 500, bu(l, t)) : hu = Du(
      l,
      t
    );
    l: do
      try {
        if (ll !== 0 && K !== null) {
          t = K;
          var n = ct;
          t: switch (ll) {
            case 1:
              ll = 0, ct = null, ru(l, t, n, 1);
              break;
            case 2:
            case 9:
              if (zs(n)) {
                ll = 0, ct = null, dm(t);
                break;
              }
              t = function() {
                ll !== 2 && ll !== 9 || cl !== l || (ll = 7), Nt(l);
              }, n.then(t, t);
              break l;
            case 3:
              ll = 7;
              break l;
            case 4:
              ll = 5;
              break l;
            case 7:
              zs(n) ? (ll = 0, ct = null, dm(t)) : (ll = 0, ct = null, ru(l, t, n, 7));
              break;
            case 5:
              var f = null;
              switch (K.tag) {
                case 26:
                  f = K.memoizedState;
                case 5:
                case 27:
                  var c = K;
                  if (f ? Fm(f) : c.stateNode.complete) {
                    ll = 0, ct = null;
                    var i = c.sibling;
                    if (i !== null) K = i;
                    else {
                      var o = c.return;
                      o !== null ? (K = o, rn(o)) : K = null;
                    }
                    break t;
                  }
              }
              ll = 0, ct = null, ru(l, t, n, 5);
              break;
            case 6:
              ll = 0, ct = null, ru(l, t, n, 6);
              break;
            case 8:
              pc(), hl = 6;
              break l;
            default:
              throw Error(d(462));
          }
        }
        Pd();
        break;
      } catch (S) {
        cm(l, S);
      }
    while (!0);
    return Gt = Ha = null, r.H = u, r.A = e, I = a, K !== null ? 0 : (cl = null, L = 0, Ge(), hl);
  }
  function Pd() {
    for (; K !== null && !Tv(); )
      vm(K);
  }
  function vm(l) {
    var t = B0(l.alternate, l, wt);
    l.memoizedProps = l.pendingProps, t === null ? rn(l) : K = t;
  }
  function dm(l) {
    var t = l, a = t.alternate;
    switch (t.tag) {
      case 15:
      case 0:
        t = p0(
          a,
          t,
          t.pendingProps,
          t.type,
          void 0,
          L
        );
        break;
      case 11:
        t = p0(
          a,
          t,
          t.pendingProps,
          t.type.render,
          t.ref,
          L
        );
        break;
      case 5:
        Lf(t);
      default:
        G0(a, t), t = K = ms(t, wt), t = B0(a, t, wt);
    }
    l.memoizedProps = l.pendingProps, t === null ? rn(l) : K = t;
  }
  function ru(l, t, a, u) {
    Gt = Ha = null, Lf(t), iu = null, Lu = 0;
    var e = t.return;
    try {
      if (Zd(
        l,
        e,
        t,
        a,
        L
      )) {
        hl = 1, nn(
          l,
          ot(a, l.current)
        ), K = null;
        return;
      }
    } catch (n) {
      if (e !== null) throw K = e, n;
      hl = 1, nn(
        l,
        ot(a, l.current)
      ), K = null;
      return;
    }
    t.flags & 32768 ? (w || u === 1 ? l = !0 : hu || (L & 536870912) !== 0 ? l = !1 : (sa = l = !0, (u === 2 || u === 9 || u === 3 || u === 6) && (u = nt.current, u !== null && u.tag === 13 && (u.flags |= 16384))), ym(t, l)) : rn(t);
  }
  function rn(l) {
    var t = l;
    do {
      if ((t.flags & 32768) !== 0) {
        ym(
          t,
          sa
        );
        return;
      }
      l = t.return;
      var a = xd(
        t.alternate,
        t,
        wt
      );
      if (a !== null) {
        K = a;
        return;
      }
      if (t = t.sibling, t !== null) {
        K = t;
        return;
      }
      K = t = l;
    } while (t !== null);
    hl === 0 && (hl = 5);
  }
  function ym(l, t) {
    do {
      var a = Ld(l.alternate, l);
      if (a !== null) {
        a.flags &= 32767, K = a;
        return;
      }
      if (a = l.return, a !== null && (a.flags |= 32768, a.subtreeFlags = 0, a.deletions = null), !t && (l = l.sibling, l !== null)) {
        K = l;
        return;
      }
      K = l = a;
    } while (l !== null);
    hl = 6, K = null;
  }
  function om(l, t, a, u, e, n, f, c, i) {
    l.cancelPendingCommit = null;
    do
      En();
    while (Ul !== 0);
    if ((I & 6) !== 0) throw Error(d(327));
    if (t !== null) {
      if (t === l.current) throw Error(d(177));
      if (n = t.lanes | t.childLanes, n |= bf, Rv(
        l,
        a,
        n,
        f,
        c,
        i
      ), l === cl && (K = cl = null, L = 0), Su = t, da = l, Wt = a, Mc = n, Uc = e, um = u, (t.subtreeFlags & 10256) !== 0 || (t.flags & 10256) !== 0 ? (l.callbackNode = null, l.callbackPriority = 0, uy(ze, function() {
        return rm(), null;
      })) : (l.callbackNode = null, l.callbackPriority = 0), u = (t.flags & 13878) !== 0, (t.subtreeFlags & 13878) !== 0 || u) {
        u = r.T, r.T = null, e = M.p, M.p = 2, f = I, I |= 4;
        try {
          Jd(l, t, a);
        } finally {
          I = f, M.p = e, r.T = u;
        }
      }
      Ul = 1, hm(), gm(), Sm();
    }
  }
  function hm() {
    if (Ul === 1) {
      Ul = 0;
      var l = da, t = Su, a = (t.flags & 13878) !== 0;
      if ((t.subtreeFlags & 13878) !== 0 || a) {
        a = r.T, r.T = null;
        var u = M.p;
        M.p = 2;
        var e = I;
        I |= 4;
        try {
          $0(t, l);
          var n = Vc, f = ts(l.containerInfo), c = n.focusedElem, i = n.selectionRange;
          if (f !== c && c && c.ownerDocument && ls(
            c.ownerDocument.documentElement,
            c
          )) {
            if (i !== null && yf(c)) {
              var o = i.start, S = i.end;
              if (S === void 0 && (S = o), "selectionStart" in c)
                c.selectionStart = o, c.selectionEnd = Math.min(
                  S,
                  c.value.length
                );
              else {
                var z = c.ownerDocument || document, h = z && z.defaultView || window;
                if (h.getSelection) {
                  var g = h.getSelection(), D = c.textContent.length, B = Math.min(i.start, D), nl = i.end === void 0 ? B : Math.min(i.end, D);
                  !g.extend && B > nl && (f = nl, nl = B, B = f);
                  var v = Pi(
                    c,
                    B
                  ), s = Pi(
                    c,
                    nl
                  );
                  if (v && s && (g.rangeCount !== 1 || g.anchorNode !== v.node || g.anchorOffset !== v.offset || g.focusNode !== s.node || g.focusOffset !== s.offset)) {
                    var y = z.createRange();
                    y.setStart(v.node, v.offset), g.removeAllRanges(), B > nl ? (g.addRange(y), g.extend(s.node, s.offset)) : (y.setEnd(s.node, s.offset), g.addRange(y));
                  }
                }
              }
            }
            for (z = [], g = c; g = g.parentNode; )
              g.nodeType === 1 && z.push({
                element: g,
                left: g.scrollLeft,
                top: g.scrollTop
              });
            for (typeof c.focus == "function" && c.focus(), c = 0; c < z.length; c++) {
              var E = z[c];
              E.element.scrollLeft = E.left, E.element.scrollTop = E.top;
            }
          }
          Rn = !!Zc, Vc = Zc = null;
        } finally {
          I = e, M.p = u, r.T = a;
        }
      }
      l.current = t, Ul = 2;
    }
  }
  function gm() {
    if (Ul === 2) {
      Ul = 0;
      var l = da, t = Su, a = (t.flags & 8772) !== 0;
      if ((t.subtreeFlags & 8772) !== 0 || a) {
        a = r.T, r.T = null;
        var u = M.p;
        M.p = 2;
        var e = I;
        I |= 4;
        try {
          x0(l, t.alternate, t);
        } finally {
          I = e, M.p = u, r.T = a;
        }
      }
      Ul = 3;
    }
  }
  function Sm() {
    if (Ul === 4 || Ul === 3) {
      Ul = 0, Av();
      var l = da, t = Su, a = Wt, u = um;
      (t.subtreeFlags & 10256) !== 0 || (t.flags & 10256) !== 0 ? Ul = 5 : (Ul = 0, Su = da = null, bm(l, l.pendingLanes));
      var e = l.pendingLanes;
      if (e === 0 && (va = null), wn(a), t = t.stateNode, tt && typeof tt.onCommitFiberRoot == "function")
        try {
          tt.onCommitFiberRoot(
            Uu,
            t,
            void 0,
            (t.current.flags & 128) === 128
          );
        } catch {
        }
      if (u !== null) {
        t = r.T, e = M.p, M.p = 2, r.T = null;
        try {
          for (var n = l.onRecoverableError, f = 0; f < u.length; f++) {
            var c = u[f];
            n(c.value, {
              componentStack: c.stack
            });
          }
        } finally {
          r.T = t, M.p = e;
        }
      }
      (Wt & 3) !== 0 && En(), Nt(l), e = l.pendingLanes, (a & 261930) !== 0 && (e & 42) !== 0 ? l === Dc ? ie++ : (ie = 0, Dc = l) : ie = 0, se(0);
    }
  }
  function bm(l, t) {
    (l.pooledCacheLanes &= t) === 0 && (t = l.pooledCache, t != null && (l.pooledCache = null, Ku(t)));
  }
  function En() {
    return hm(), gm(), Sm(), rm();
  }
  function rm() {
    if (Ul !== 5) return !1;
    var l = da, t = Mc;
    Mc = 0;
    var a = wn(Wt), u = r.T, e = M.p;
    try {
      M.p = 32 > a ? 32 : a, r.T = null, a = Uc, Uc = null;
      var n = da, f = Wt;
      if (Ul = 0, Su = da = null, Wt = 0, (I & 6) !== 0) throw Error(d(331));
      var c = I;
      if (I |= 4, lm(n.current), F0(
        n,
        n.current,
        f,
        a
      ), I = c, se(0, !1), tt && typeof tt.onPostCommitFiberRoot == "function")
        try {
          tt.onPostCommitFiberRoot(Uu, n);
        } catch {
        }
      return !0;
    } finally {
      M.p = e, r.T = u, bm(l, t);
    }
  }
  function Em(l, t, a) {
    t = ot(a, t), t = fc(l.stateNode, t, 2), l = na(l, t, 2), l !== null && (pu(l, 2), Nt(l));
  }
  function tl(l, t, a) {
    if (l.tag === 3)
      Em(l, l, a);
    else
      for (; t !== null; ) {
        if (t.tag === 3) {
          Em(
            t,
            l,
            a
          );
          break;
        } else if (t.tag === 1) {
          var u = t.stateNode;
          if (typeof t.type.getDerivedStateFromError == "function" || typeof u.componentDidCatch == "function" && (va === null || !va.has(u))) {
            l = ot(a, l), a = z0(2), u = na(t, a, 2), u !== null && (T0(
              a,
              u,
              t,
              l
            ), pu(u, 2), Nt(u));
            break;
          }
        }
        t = t.return;
      }
  }
  function Hc(l, t, a) {
    var u = l.pingCache;
    if (u === null) {
      u = l.pingCache = new $d();
      var e = /* @__PURE__ */ new Set();
      u.set(t, e);
    } else
      e = u.get(t), e === void 0 && (e = /* @__PURE__ */ new Set(), u.set(t, e));
    e.has(a) || (Ac = !0, e.add(a), l = ly.bind(null, l, t, a), t.then(l, l));
  }
  function ly(l, t, a) {
    var u = l.pingCache;
    u !== null && u.delete(t), l.pingedLanes |= l.suspendedLanes & a, l.warmLanes &= ~a, cl === l && (L & a) === a && (hl === 4 || hl === 3 && (L & 62914560) === L && 300 > lt() - on ? (I & 2) === 0 && bu(l, 0) : _c |= a, gu === L && (gu = 0)), Nt(l);
  }
  function zm(l, t) {
    t === 0 && (t = hi()), l = Da(l, t), l !== null && (pu(l, t), Nt(l));
  }
  function ty(l) {
    var t = l.memoizedState, a = 0;
    t !== null && (a = t.retryLane), zm(l, a);
  }
  function ay(l, t) {
    var a = 0;
    switch (l.tag) {
      case 31:
      case 13:
        var u = l.stateNode, e = l.memoizedState;
        e !== null && (a = e.retryLane);
        break;
      case 19:
        u = l.stateNode;
        break;
      case 22:
        u = l.stateNode._retryCache;
        break;
      default:
        throw Error(d(314));
    }
    u !== null && u.delete(t), zm(l, a);
  }
  function uy(l, t) {
    return Kn(l, t);
  }
  var zn = null, Eu = null, Rc = !1, Tn = !1, Cc = !1, oa = 0;
  function Nt(l) {
    l !== Eu && l.next === null && (Eu === null ? zn = Eu = l : Eu = Eu.next = l), Tn = !0, Rc || (Rc = !0, ny());
  }
  function se(l, t) {
    if (!Cc && Tn) {
      Cc = !0;
      do
        for (var a = !1, u = zn; u !== null; ) {
          if (l !== 0) {
            var e = u.pendingLanes;
            if (e === 0) var n = 0;
            else {
              var f = u.suspendedLanes, c = u.pingedLanes;
              n = (1 << 31 - at(42 | l) + 1) - 1, n &= e & ~(f & ~c), n = n & 201326741 ? n & 201326741 | 1 : n ? n | 2 : 0;
            }
            n !== 0 && (a = !0, Om(u, n));
          } else
            n = L, n = Oe(
              u,
              u === cl ? n : 0,
              u.cancelPendingCommit !== null || u.timeoutHandle !== -1
            ), (n & 3) === 0 || Du(u, n) || (a = !0, Om(u, n));
          u = u.next;
        }
      while (a);
      Cc = !1;
    }
  }
  function ey() {
    Tm();
  }
  function Tm() {
    Tn = Rc = !1;
    var l = 0;
    oa !== 0 && hy() && (l = oa);
    for (var t = lt(), a = null, u = zn; u !== null; ) {
      var e = u.next, n = Am(u, t);
      n === 0 ? (u.next = null, a === null ? zn = e : a.next = e, e === null && (Eu = a)) : (a = u, (l !== 0 || (n & 3) !== 0) && (Tn = !0)), u = e;
    }
    Ul !== 0 && Ul !== 5 || se(l), oa !== 0 && (oa = 0);
  }
  function Am(l, t) {
    for (var a = l.suspendedLanes, u = l.pingedLanes, e = l.expirationTimes, n = l.pendingLanes & -62914561; 0 < n; ) {
      var f = 31 - at(n), c = 1 << f, i = e[f];
      i === -1 ? ((c & a) === 0 || (c & u) !== 0) && (e[f] = Hv(c, t)) : i <= t && (l.expiredLanes |= c), n &= ~c;
    }
    if (t = cl, a = L, a = Oe(
      l,
      l === t ? a : 0,
      l.cancelPendingCommit !== null || l.timeoutHandle !== -1
    ), u = l.callbackNode, a === 0 || l === t && (ll === 2 || ll === 9) || l.cancelPendingCommit !== null)
      return u !== null && u !== null && xn(u), l.callbackNode = null, l.callbackPriority = 0;
    if ((a & 3) === 0 || Du(l, a)) {
      if (t = a & -a, t === l.callbackPriority) return t;
      switch (u !== null && xn(u), wn(a)) {
        case 2:
        case 8:
          a = yi;
          break;
        case 32:
          a = ze;
          break;
        case 268435456:
          a = oi;
          break;
        default:
          a = ze;
      }
      return u = _m.bind(null, l), a = Kn(a, u), l.callbackPriority = t, l.callbackNode = a, t;
    }
    return u !== null && u !== null && xn(u), l.callbackPriority = 2, l.callbackNode = null, 2;
  }
  function _m(l, t) {
    if (Ul !== 0 && Ul !== 5)
      return l.callbackNode = null, l.callbackPriority = 0, null;
    var a = l.callbackNode;
    if (En() && l.callbackNode !== a)
      return null;
    var u = L;
    return u = Oe(
      l,
      l === cl ? u : 0,
      l.cancelPendingCommit !== null || l.timeoutHandle !== -1
    ), u === 0 ? null : (nm(l, u, t), Am(l, lt()), l.callbackNode != null && l.callbackNode === a ? _m.bind(null, l) : null);
  }
  function Om(l, t) {
    if (En()) return null;
    nm(l, t, !0);
  }
  function ny() {
    Sy(function() {
      (I & 6) !== 0 ? Kn(
        di,
        ey
      ) : Tm();
    });
  }
  function qc() {
    if (oa === 0) {
      var l = nu;
      l === 0 && (l = Te, Te <<= 1, (Te & 261888) === 0 && (Te = 256)), oa = l;
    }
    return oa;
  }
  function Mm(l) {
    return l == null || typeof l == "symbol" || typeof l == "boolean" ? null : typeof l == "function" ? l : pe("" + l);
  }
  function Um(l, t) {
    var a = t.ownerDocument.createElement("input");
    return a.name = t.name, a.value = t.value, l.id && a.setAttribute("form", l.id), t.parentNode.insertBefore(a, t), l = new FormData(l), a.parentNode.removeChild(a), l;
  }
  function fy(l, t, a, u, e) {
    if (t === "submit" && a && a.stateNode === e) {
      var n = Mm(
        (e[Jl] || null).action
      ), f = u.submitter;
      f && (t = (t = f[Jl] || null) ? Mm(t.formAction) : f.getAttribute("formAction"), t !== null && (n = t, f = null));
      var c = new Ce(
        "action",
        "action",
        null,
        u,
        e
      );
      l.push({
        event: c,
        listeners: [
          {
            instance: null,
            listener: function() {
              if (u.defaultPrevented) {
                if (oa !== 0) {
                  var i = f ? Um(e, f) : new FormData(e);
                  lc(
                    a,
                    {
                      pending: !0,
                      data: i,
                      method: e.method,
                      action: n
                    },
                    null,
                    i
                  );
                }
              } else
                typeof n == "function" && (c.preventDefault(), i = f ? Um(e, f) : new FormData(e), lc(
                  a,
                  {
                    pending: !0,
                    data: i,
                    method: e.method,
                    action: n
                  },
                  n,
                  i
                ));
            },
            currentTarget: e
          }
        ]
      });
    }
  }
  for (var Bc = 0; Bc < Sf.length; Bc++) {
    var Yc = Sf[Bc], cy = Yc.toLowerCase(), iy = Yc[0].toUpperCase() + Yc.slice(1);
    At(
      cy,
      "on" + iy
    );
  }
  At(es, "onAnimationEnd"), At(ns, "onAnimationIteration"), At(fs, "onAnimationStart"), At("dblclick", "onDoubleClick"), At("focusin", "onFocus"), At("focusout", "onBlur"), At(_d, "onTransitionRun"), At(Od, "onTransitionStart"), At(Md, "onTransitionCancel"), At(cs, "onTransitionEnd"), La("onMouseEnter", ["mouseout", "mouseover"]), La("onMouseLeave", ["mouseout", "mouseover"]), La("onPointerEnter", ["pointerout", "pointerover"]), La("onPointerLeave", ["pointerout", "pointerover"]), _a(
    "onChange",
    "change click focusin focusout input keydown keyup selectionchange".split(" ")
  ), _a(
    "onSelect",
    "focusout contextmenu dragend focusin keydown keyup mousedown mouseup selectionchange".split(
      " "
    )
  ), _a("onBeforeInput", [
    "compositionend",
    "keypress",
    "textInput",
    "paste"
  ]), _a(
    "onCompositionEnd",
    "compositionend focusout keydown keypress keyup mousedown".split(" ")
  ), _a(
    "onCompositionStart",
    "compositionstart focusout keydown keypress keyup mousedown".split(" ")
  ), _a(
    "onCompositionUpdate",
    "compositionupdate focusout keydown keypress keyup mousedown".split(" ")
  );
  var me = "abort canplay canplaythrough durationchange emptied encrypted ended error loadeddata loadedmetadata loadstart pause play playing progress ratechange resize seeked seeking stalled suspend timeupdate volumechange waiting".split(
    " "
  ), sy = new Set(
    "beforetoggle cancel close invalid load scroll scrollend toggle".split(" ").concat(me)
  );
  function Dm(l, t) {
    t = (t & 4) !== 0;
    for (var a = 0; a < l.length; a++) {
      var u = l[a], e = u.event;
      u = u.listeners;
      l: {
        var n = void 0;
        if (t)
          for (var f = u.length - 1; 0 <= f; f--) {
            var c = u[f], i = c.instance, o = c.currentTarget;
            if (c = c.listener, i !== n && e.isPropagationStopped())
              break l;
            n = c, e.currentTarget = o;
            try {
              n(e);
            } catch (S) {
              Ye(S);
            }
            e.currentTarget = null, n = i;
          }
        else
          for (f = 0; f < u.length; f++) {
            if (c = u[f], i = c.instance, o = c.currentTarget, c = c.listener, i !== n && e.isPropagationStopped())
              break l;
            n = c, e.currentTarget = o;
            try {
              n(e);
            } catch (S) {
              Ye(S);
            }
            e.currentTarget = null, n = i;
          }
      }
    }
  }
  function x(l, t) {
    var a = t[Wn];
    a === void 0 && (a = t[Wn] = /* @__PURE__ */ new Set());
    var u = l + "__bubble";
    a.has(u) || (pm(t, l, 2, !1), a.add(u));
  }
  function Gc(l, t, a) {
    var u = 0;
    t && (u |= 4), pm(
      a,
      l,
      u,
      t
    );
  }
  var An = "_reactListening" + Math.random().toString(36).slice(2);
  function Xc(l) {
    if (!l[An]) {
      l[An] = !0, Ti.forEach(function(a) {
        a !== "selectionchange" && (sy.has(a) || Gc(a, !1, l), Gc(a, !0, l));
      });
      var t = l.nodeType === 9 ? l : l.ownerDocument;
      t === null || t[An] || (t[An] = !0, Gc("selectionchange", !1, t));
    }
  }
  function pm(l, t, a, u) {
    switch (ev(t)) {
      case 2:
        var e = Gy;
        break;
      case 8:
        e = Xy;
        break;
      default:
        e = Pc;
    }
    a = e.bind(
      null,
      t,
      a,
      l
    ), e = void 0, !uf || t !== "touchstart" && t !== "touchmove" && t !== "wheel" || (e = !0), u ? e !== void 0 ? l.addEventListener(t, a, {
      capture: !0,
      passive: e
    }) : l.addEventListener(t, a, !0) : e !== void 0 ? l.addEventListener(t, a, {
      passive: e
    }) : l.addEventListener(t, a, !1);
  }
  function Qc(l, t, a, u, e) {
    var n = u;
    if ((t & 1) === 0 && (t & 2) === 0 && u !== null)
      l: for (; ; ) {
        if (u === null) return;
        var f = u.tag;
        if (f === 3 || f === 4) {
          var c = u.stateNode.containerInfo;
          if (c === e) break;
          if (f === 4)
            for (f = u.return; f !== null; ) {
              var i = f.tag;
              if ((i === 3 || i === 4) && f.stateNode.containerInfo === e)
                return;
              f = f.return;
            }
          for (; c !== null; ) {
            if (f = Va(c), f === null) return;
            if (i = f.tag, i === 5 || i === 6 || i === 26 || i === 27) {
              u = n = f;
              continue l;
            }
            c = c.parentNode;
          }
        }
        u = u.return;
      }
    qi(function() {
      var o = n, S = tf(a), z = [];
      l: {
        var h = is.get(l);
        if (h !== void 0) {
          var g = Ce, D = l;
          switch (l) {
            case "keypress":
              if (He(a) === 0) break l;
            case "keydown":
            case "keyup":
              g = ad;
              break;
            case "focusin":
              D = "focus", g = cf;
              break;
            case "focusout":
              D = "blur", g = cf;
              break;
            case "beforeblur":
            case "afterblur":
              g = cf;
              break;
            case "click":
              if (a.button === 2) break l;
            case "auxclick":
            case "dblclick":
            case "mousedown":
            case "mousemove":
            case "mouseup":
            case "mouseout":
            case "mouseover":
            case "contextmenu":
              g = Gi;
              break;
            case "drag":
            case "dragend":
            case "dragenter":
            case "dragexit":
            case "dragleave":
            case "dragover":
            case "dragstart":
            case "drop":
              g = xv;
              break;
            case "touchcancel":
            case "touchend":
            case "touchmove":
            case "touchstart":
              g = nd;
              break;
            case es:
            case ns:
            case fs:
              g = wv;
              break;
            case cs:
              g = cd;
              break;
            case "scroll":
            case "scrollend":
              g = Vv;
              break;
            case "wheel":
              g = sd;
              break;
            case "copy":
            case "cut":
            case "paste":
              g = $v;
              break;
            case "gotpointercapture":
            case "lostpointercapture":
            case "pointercancel":
            case "pointerdown":
            case "pointermove":
            case "pointerout":
            case "pointerover":
            case "pointerup":
              g = Qi;
              break;
            case "toggle":
            case "beforetoggle":
              g = vd;
          }
          var B = (t & 4) !== 0, nl = !B && (l === "scroll" || l === "scrollend"), v = B ? h !== null ? h + "Capture" : null : h;
          B = [];
          for (var s = o, y; s !== null; ) {
            var E = s;
            if (y = E.stateNode, E = E.tag, E !== 5 && E !== 26 && E !== 27 || y === null || v === null || (E = Ru(s, v), E != null && B.push(
              ve(s, E, y)
            )), nl) break;
            s = s.return;
          }
          0 < B.length && (h = new g(
            h,
            D,
            null,
            a,
            S
          ), z.push({ event: h, listeners: B }));
        }
      }
      if ((t & 7) === 0) {
        l: {
          if (h = l === "mouseover" || l === "pointerover", g = l === "mouseout" || l === "pointerout", h && a !== lf && (D = a.relatedTarget || a.fromElement) && (Va(D) || D[Za]))
            break l;
          if ((g || h) && (h = S.window === S ? S : (h = S.ownerDocument) ? h.defaultView || h.parentWindow : window, g ? (D = a.relatedTarget || a.toElement, g = o, D = D ? Va(D) : null, D !== null && (nl = Rl(D), B = D.tag, D !== nl || B !== 5 && B !== 27 && B !== 6) && (D = null)) : (g = null, D = o), g !== D)) {
            if (B = Gi, E = "onMouseLeave", v = "onMouseEnter", s = "mouse", (l === "pointerout" || l === "pointerover") && (B = Qi, E = "onPointerLeave", v = "onPointerEnter", s = "pointer"), nl = g == null ? h : Hu(g), y = D == null ? h : Hu(D), h = new B(
              E,
              s + "leave",
              g,
              a,
              S
            ), h.target = nl, h.relatedTarget = y, E = null, Va(S) === o && (B = new B(
              v,
              s + "enter",
              D,
              a,
              S
            ), B.target = y, B.relatedTarget = nl, E = B), nl = E, g && D)
              t: {
                for (B = my, v = g, s = D, y = 0, E = v; E; E = B(E))
                  y++;
                E = 0;
                for (var q = s; q; q = B(q))
                  E++;
                for (; 0 < y - E; )
                  v = B(v), y--;
                for (; 0 < E - y; )
                  s = B(s), E--;
                for (; y--; ) {
                  if (v === s || s !== null && v === s.alternate) {
                    B = v;
                    break t;
                  }
                  v = B(v), s = B(s);
                }
                B = null;
              }
            else B = null;
            g !== null && Nm(
              z,
              h,
              g,
              B,
              !1
            ), D !== null && nl !== null && Nm(
              z,
              nl,
              D,
              B,
              !0
            );
          }
        }
        l: {
          if (h = o ? Hu(o) : window, g = h.nodeName && h.nodeName.toLowerCase(), g === "select" || g === "input" && h.type === "file")
            var $ = wi;
          else if (Li(h))
            if (Wi)
              $ = zd;
            else {
              $ = rd;
              var R = bd;
            }
          else
            g = h.nodeName, !g || g.toLowerCase() !== "input" || h.type !== "checkbox" && h.type !== "radio" ? o && Pn(o.elementType) && ($ = wi) : $ = Ed;
          if ($ && ($ = $(l, o))) {
            Ji(
              z,
              $,
              a,
              S
            );
            break l;
          }
          R && R(l, h, o), l === "focusout" && o && h.type === "number" && o.memoizedProps.value != null && In(h, "number", h.value);
        }
        switch (R = o ? Hu(o) : window, l) {
          case "focusin":
            (Li(R) || R.contentEditable === "true") && (Fa = R, of = o, ju = null);
            break;
          case "focusout":
            ju = of = Fa = null;
            break;
          case "mousedown":
            hf = !0;
            break;
          case "contextmenu":
          case "mouseup":
          case "dragend":
            hf = !1, as(z, a, S);
            break;
          case "selectionchange":
            if (Ad) break;
          case "keydown":
          case "keyup":
            as(z, a, S);
        }
        var j;
        if (mf)
          l: {
            switch (l) {
              case "compositionstart":
                var J = "onCompositionStart";
                break l;
              case "compositionend":
                J = "onCompositionEnd";
                break l;
              case "compositionupdate":
                J = "onCompositionUpdate";
                break l;
            }
            J = void 0;
          }
        else
          ka ? Ki(l, a) && (J = "onCompositionEnd") : l === "keydown" && a.keyCode === 229 && (J = "onCompositionStart");
        J && (ji && a.locale !== "ko" && (ka || J !== "onCompositionStart" ? J === "onCompositionEnd" && ka && (j = Bi()) : (It = S, ef = "value" in It ? It.value : It.textContent, ka = !0)), R = _n(o, J), 0 < R.length && (J = new Xi(
          J,
          l,
          null,
          a,
          S
        ), z.push({ event: J, listeners: R }), j ? J.data = j : (j = xi(a), j !== null && (J.data = j)))), (j = yd ? od(l, a) : hd(l, a)) && (J = _n(o, "onBeforeInput"), 0 < J.length && (R = new Xi(
          "onBeforeInput",
          "beforeinput",
          null,
          a,
          S
        ), z.push({
          event: R,
          listeners: J
        }), R.data = j)), fy(
          z,
          l,
          o,
          a,
          S
        );
      }
      Dm(z, t);
    });
  }
  function ve(l, t, a) {
    return {
      instance: l,
      listener: t,
      currentTarget: a
    };
  }
  function _n(l, t) {
    for (var a = t + "Capture", u = []; l !== null; ) {
      var e = l, n = e.stateNode;
      if (e = e.tag, e !== 5 && e !== 26 && e !== 27 || n === null || (e = Ru(l, a), e != null && u.unshift(
        ve(l, e, n)
      ), e = Ru(l, t), e != null && u.push(
        ve(l, e, n)
      )), l.tag === 3) return u;
      l = l.return;
    }
    return [];
  }
  function my(l) {
    if (l === null) return null;
    do
      l = l.return;
    while (l && l.tag !== 5 && l.tag !== 27);
    return l || null;
  }
  function Nm(l, t, a, u, e) {
    for (var n = t._reactName, f = []; a !== null && a !== u; ) {
      var c = a, i = c.alternate, o = c.stateNode;
      if (c = c.tag, i !== null && i === u) break;
      c !== 5 && c !== 26 && c !== 27 || o === null || (i = o, e ? (o = Ru(a, n), o != null && f.unshift(
        ve(a, o, i)
      )) : e || (o = Ru(a, n), o != null && f.push(
        ve(a, o, i)
      ))), a = a.return;
    }
    f.length !== 0 && l.push({ event: t, listeners: f });
  }
  var vy = /\r\n?/g, dy = /\u0000|\uFFFD/g;
  function Hm(l) {
    return (typeof l == "string" ? l : "" + l).replace(vy, `
`).replace(dy, "");
  }
  function Rm(l, t) {
    return t = Hm(t), Hm(l) === t;
  }
  function el(l, t, a, u, e, n) {
    switch (a) {
      case "children":
        typeof u == "string" ? t === "body" || t === "textarea" && u === "" || wa(l, u) : (typeof u == "number" || typeof u == "bigint") && t !== "body" && wa(l, "" + u);
        break;
      case "className":
        Ue(l, "class", u);
        break;
      case "tabIndex":
        Ue(l, "tabindex", u);
        break;
      case "dir":
      case "role":
      case "viewBox":
      case "width":
      case "height":
        Ue(l, a, u);
        break;
      case "style":
        Ri(l, u, n);
        break;
      case "data":
        if (t !== "object") {
          Ue(l, "data", u);
          break;
        }
      case "src":
      case "href":
        if (u === "" && (t !== "a" || a !== "href")) {
          l.removeAttribute(a);
          break;
        }
        if (u == null || typeof u == "function" || typeof u == "symbol" || typeof u == "boolean") {
          l.removeAttribute(a);
          break;
        }
        u = pe("" + u), l.setAttribute(a, u);
        break;
      case "action":
      case "formAction":
        if (typeof u == "function") {
          l.setAttribute(
            a,
            "javascript:throw new Error('A React form was unexpectedly submitted. If you called form.submit() manually, consider using form.requestSubmit() instead. If you\\'re trying to use event.stopPropagation() in a submit event handler, consider also calling event.preventDefault().')"
          );
          break;
        } else
          typeof n == "function" && (a === "formAction" ? (t !== "input" && el(l, t, "name", e.name, e, null), el(
            l,
            t,
            "formEncType",
            e.formEncType,
            e,
            null
          ), el(
            l,
            t,
            "formMethod",
            e.formMethod,
            e,
            null
          ), el(
            l,
            t,
            "formTarget",
            e.formTarget,
            e,
            null
          )) : (el(l, t, "encType", e.encType, e, null), el(l, t, "method", e.method, e, null), el(l, t, "target", e.target, e, null)));
        if (u == null || typeof u == "symbol" || typeof u == "boolean") {
          l.removeAttribute(a);
          break;
        }
        u = pe("" + u), l.setAttribute(a, u);
        break;
      case "onClick":
        u != null && (l.onclick = Ct);
        break;
      case "onScroll":
        u != null && x("scroll", l);
        break;
      case "onScrollEnd":
        u != null && x("scrollend", l);
        break;
      case "dangerouslySetInnerHTML":
        if (u != null) {
          if (typeof u != "object" || !("__html" in u))
            throw Error(d(61));
          if (a = u.__html, a != null) {
            if (e.children != null) throw Error(d(60));
            l.innerHTML = a;
          }
        }
        break;
      case "multiple":
        l.multiple = u && typeof u != "function" && typeof u != "symbol";
        break;
      case "muted":
        l.muted = u && typeof u != "function" && typeof u != "symbol";
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "defaultValue":
      case "defaultChecked":
      case "innerHTML":
      case "ref":
        break;
      case "autoFocus":
        break;
      case "xlinkHref":
        if (u == null || typeof u == "function" || typeof u == "boolean" || typeof u == "symbol") {
          l.removeAttribute("xlink:href");
          break;
        }
        a = pe("" + u), l.setAttributeNS(
          "http://www.w3.org/1999/xlink",
          "xlink:href",
          a
        );
        break;
      case "contentEditable":
      case "spellCheck":
      case "draggable":
      case "value":
      case "autoReverse":
      case "externalResourcesRequired":
      case "focusable":
      case "preserveAlpha":
        u != null && typeof u != "function" && typeof u != "symbol" ? l.setAttribute(a, "" + u) : l.removeAttribute(a);
        break;
      case "inert":
      case "allowFullScreen":
      case "async":
      case "autoPlay":
      case "controls":
      case "default":
      case "defer":
      case "disabled":
      case "disablePictureInPicture":
      case "disableRemotePlayback":
      case "formNoValidate":
      case "hidden":
      case "loop":
      case "noModule":
      case "noValidate":
      case "open":
      case "playsInline":
      case "readOnly":
      case "required":
      case "reversed":
      case "scoped":
      case "seamless":
      case "itemScope":
        u && typeof u != "function" && typeof u != "symbol" ? l.setAttribute(a, "") : l.removeAttribute(a);
        break;
      case "capture":
      case "download":
        u === !0 ? l.setAttribute(a, "") : u !== !1 && u != null && typeof u != "function" && typeof u != "symbol" ? l.setAttribute(a, u) : l.removeAttribute(a);
        break;
      case "cols":
      case "rows":
      case "size":
      case "span":
        u != null && typeof u != "function" && typeof u != "symbol" && !isNaN(u) && 1 <= u ? l.setAttribute(a, u) : l.removeAttribute(a);
        break;
      case "rowSpan":
      case "start":
        u == null || typeof u == "function" || typeof u == "symbol" || isNaN(u) ? l.removeAttribute(a) : l.setAttribute(a, u);
        break;
      case "popover":
        x("beforetoggle", l), x("toggle", l), Me(l, "popover", u);
        break;
      case "xlinkActuate":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:actuate",
          u
        );
        break;
      case "xlinkArcrole":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:arcrole",
          u
        );
        break;
      case "xlinkRole":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:role",
          u
        );
        break;
      case "xlinkShow":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:show",
          u
        );
        break;
      case "xlinkTitle":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:title",
          u
        );
        break;
      case "xlinkType":
        Rt(
          l,
          "http://www.w3.org/1999/xlink",
          "xlink:type",
          u
        );
        break;
      case "xmlBase":
        Rt(
          l,
          "http://www.w3.org/XML/1998/namespace",
          "xml:base",
          u
        );
        break;
      case "xmlLang":
        Rt(
          l,
          "http://www.w3.org/XML/1998/namespace",
          "xml:lang",
          u
        );
        break;
      case "xmlSpace":
        Rt(
          l,
          "http://www.w3.org/XML/1998/namespace",
          "xml:space",
          u
        );
        break;
      case "is":
        Me(l, "is", u);
        break;
      case "innerText":
      case "textContent":
        break;
      default:
        (!(2 < a.length) || a[0] !== "o" && a[0] !== "O" || a[1] !== "n" && a[1] !== "N") && (a = jv.get(a) || a, Me(l, a, u));
    }
  }
  function jc(l, t, a, u, e, n) {
    switch (a) {
      case "style":
        Ri(l, u, n);
        break;
      case "dangerouslySetInnerHTML":
        if (u != null) {
          if (typeof u != "object" || !("__html" in u))
            throw Error(d(61));
          if (a = u.__html, a != null) {
            if (e.children != null) throw Error(d(60));
            l.innerHTML = a;
          }
        }
        break;
      case "children":
        typeof u == "string" ? wa(l, u) : (typeof u == "number" || typeof u == "bigint") && wa(l, "" + u);
        break;
      case "onScroll":
        u != null && x("scroll", l);
        break;
      case "onScrollEnd":
        u != null && x("scrollend", l);
        break;
      case "onClick":
        u != null && (l.onclick = Ct);
        break;
      case "suppressContentEditableWarning":
      case "suppressHydrationWarning":
      case "innerHTML":
      case "ref":
        break;
      case "innerText":
      case "textContent":
        break;
      default:
        if (!Ai.hasOwnProperty(a))
          l: {
            if (a[0] === "o" && a[1] === "n" && (e = a.endsWith("Capture"), t = a.slice(2, e ? a.length - 7 : void 0), n = l[Jl] || null, n = n != null ? n[a] : null, typeof n == "function" && l.removeEventListener(t, n, e), typeof u == "function")) {
              typeof n != "function" && n !== null && (a in l ? l[a] = null : l.hasAttribute(a) && l.removeAttribute(a)), l.addEventListener(t, u, e);
              break l;
            }
            a in l ? l[a] = u : u === !0 ? l.setAttribute(a, "") : Me(l, a, u);
          }
    }
  }
  function Xl(l, t, a) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "img":
        x("error", l), x("load", l);
        var u = !1, e = !1, n;
        for (n in a)
          if (a.hasOwnProperty(n)) {
            var f = a[n];
            if (f != null)
              switch (n) {
                case "src":
                  u = !0;
                  break;
                case "srcSet":
                  e = !0;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  throw Error(d(137, t));
                default:
                  el(l, t, n, f, a, null);
              }
          }
        e && el(l, t, "srcSet", a.srcSet, a, null), u && el(l, t, "src", a.src, a, null);
        return;
      case "input":
        x("invalid", l);
        var c = n = f = e = null, i = null, o = null;
        for (u in a)
          if (a.hasOwnProperty(u)) {
            var S = a[u];
            if (S != null)
              switch (u) {
                case "name":
                  e = S;
                  break;
                case "type":
                  f = S;
                  break;
                case "checked":
                  i = S;
                  break;
                case "defaultChecked":
                  o = S;
                  break;
                case "value":
                  n = S;
                  break;
                case "defaultValue":
                  c = S;
                  break;
                case "children":
                case "dangerouslySetInnerHTML":
                  if (S != null)
                    throw Error(d(137, t));
                  break;
                default:
                  el(l, t, u, S, a, null);
              }
          }
        Di(
          l,
          n,
          c,
          i,
          o,
          f,
          e,
          !1
        );
        return;
      case "select":
        x("invalid", l), u = f = n = null;
        for (e in a)
          if (a.hasOwnProperty(e) && (c = a[e], c != null))
            switch (e) {
              case "value":
                n = c;
                break;
              case "defaultValue":
                f = c;
                break;
              case "multiple":
                u = c;
              default:
                el(l, t, e, c, a, null);
            }
        t = n, a = f, l.multiple = !!u, t != null ? Ja(l, !!u, t, !1) : a != null && Ja(l, !!u, a, !0);
        return;
      case "textarea":
        x("invalid", l), n = e = u = null;
        for (f in a)
          if (a.hasOwnProperty(f) && (c = a[f], c != null))
            switch (f) {
              case "value":
                u = c;
                break;
              case "defaultValue":
                e = c;
                break;
              case "children":
                n = c;
                break;
              case "dangerouslySetInnerHTML":
                if (c != null) throw Error(d(91));
                break;
              default:
                el(l, t, f, c, a, null);
            }
        Ni(l, u, e, n);
        return;
      case "option":
        for (i in a)
          a.hasOwnProperty(i) && (u = a[i], u != null) && (i === "selected" ? l.selected = u && typeof u != "function" && typeof u != "symbol" : el(l, t, i, u, a, null));
        return;
      case "dialog":
        x("beforetoggle", l), x("toggle", l), x("cancel", l), x("close", l);
        break;
      case "iframe":
      case "object":
        x("load", l);
        break;
      case "video":
      case "audio":
        for (u = 0; u < me.length; u++)
          x(me[u], l);
        break;
      case "image":
        x("error", l), x("load", l);
        break;
      case "details":
        x("toggle", l);
        break;
      case "embed":
      case "source":
      case "link":
        x("error", l), x("load", l);
      case "area":
      case "base":
      case "br":
      case "col":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "track":
      case "wbr":
      case "menuitem":
        for (o in a)
          if (a.hasOwnProperty(o) && (u = a[o], u != null))
            switch (o) {
              case "children":
              case "dangerouslySetInnerHTML":
                throw Error(d(137, t));
              default:
                el(l, t, o, u, a, null);
            }
        return;
      default:
        if (Pn(t)) {
          for (S in a)
            a.hasOwnProperty(S) && (u = a[S], u !== void 0 && jc(
              l,
              t,
              S,
              u,
              a,
              void 0
            ));
          return;
        }
    }
    for (c in a)
      a.hasOwnProperty(c) && (u = a[c], u != null && el(l, t, c, u, a, null));
  }
  function yy(l, t, a, u) {
    switch (t) {
      case "div":
      case "span":
      case "svg":
      case "path":
      case "a":
      case "g":
      case "p":
      case "li":
        break;
      case "input":
        var e = null, n = null, f = null, c = null, i = null, o = null, S = null;
        for (g in a) {
          var z = a[g];
          if (a.hasOwnProperty(g) && z != null)
            switch (g) {
              case "checked":
                break;
              case "value":
                break;
              case "defaultValue":
                i = z;
              default:
                u.hasOwnProperty(g) || el(l, t, g, null, u, z);
            }
        }
        for (var h in u) {
          var g = u[h];
          if (z = a[h], u.hasOwnProperty(h) && (g != null || z != null))
            switch (h) {
              case "type":
                n = g;
                break;
              case "name":
                e = g;
                break;
              case "checked":
                o = g;
                break;
              case "defaultChecked":
                S = g;
                break;
              case "value":
                f = g;
                break;
              case "defaultValue":
                c = g;
                break;
              case "children":
              case "dangerouslySetInnerHTML":
                if (g != null)
                  throw Error(d(137, t));
                break;
              default:
                g !== z && el(
                  l,
                  t,
                  h,
                  g,
                  u,
                  z
                );
            }
        }
        Fn(
          l,
          f,
          c,
          i,
          o,
          S,
          n,
          e
        );
        return;
      case "select":
        g = f = c = h = null;
        for (n in a)
          if (i = a[n], a.hasOwnProperty(n) && i != null)
            switch (n) {
              case "value":
                break;
              case "multiple":
                g = i;
              default:
                u.hasOwnProperty(n) || el(
                  l,
                  t,
                  n,
                  null,
                  u,
                  i
                );
            }
        for (e in u)
          if (n = u[e], i = a[e], u.hasOwnProperty(e) && (n != null || i != null))
            switch (e) {
              case "value":
                h = n;
                break;
              case "defaultValue":
                c = n;
                break;
              case "multiple":
                f = n;
              default:
                n !== i && el(
                  l,
                  t,
                  e,
                  n,
                  u,
                  i
                );
            }
        t = c, a = f, u = g, h != null ? Ja(l, !!a, h, !1) : !!u != !!a && (t != null ? Ja(l, !!a, t, !0) : Ja(l, !!a, a ? [] : "", !1));
        return;
      case "textarea":
        g = h = null;
        for (c in a)
          if (e = a[c], a.hasOwnProperty(c) && e != null && !u.hasOwnProperty(c))
            switch (c) {
              case "value":
                break;
              case "children":
                break;
              default:
                el(l, t, c, null, u, e);
            }
        for (f in u)
          if (e = u[f], n = a[f], u.hasOwnProperty(f) && (e != null || n != null))
            switch (f) {
              case "value":
                h = e;
                break;
              case "defaultValue":
                g = e;
                break;
              case "children":
                break;
              case "dangerouslySetInnerHTML":
                if (e != null) throw Error(d(91));
                break;
              default:
                e !== n && el(l, t, f, e, u, n);
            }
        pi(l, h, g);
        return;
      case "option":
        for (var D in a)
          h = a[D], a.hasOwnProperty(D) && h != null && !u.hasOwnProperty(D) && (D === "selected" ? l.selected = !1 : el(
            l,
            t,
            D,
            null,
            u,
            h
          ));
        for (i in u)
          h = u[i], g = a[i], u.hasOwnProperty(i) && h !== g && (h != null || g != null) && (i === "selected" ? l.selected = h && typeof h != "function" && typeof h != "symbol" : el(
            l,
            t,
            i,
            h,
            u,
            g
          ));
        return;
      case "img":
      case "link":
      case "area":
      case "base":
      case "br":
      case "col":
      case "embed":
      case "hr":
      case "keygen":
      case "meta":
      case "param":
      case "source":
      case "track":
      case "wbr":
      case "menuitem":
        for (var B in a)
          h = a[B], a.hasOwnProperty(B) && h != null && !u.hasOwnProperty(B) && el(l, t, B, null, u, h);
        for (o in u)
          if (h = u[o], g = a[o], u.hasOwnProperty(o) && h !== g && (h != null || g != null))
            switch (o) {
              case "children":
              case "dangerouslySetInnerHTML":
                if (h != null)
                  throw Error(d(137, t));
                break;
              default:
                el(
                  l,
                  t,
                  o,
                  h,
                  u,
                  g
                );
            }
        return;
      default:
        if (Pn(t)) {
          for (var nl in a)
            h = a[nl], a.hasOwnProperty(nl) && h !== void 0 && !u.hasOwnProperty(nl) && jc(
              l,
              t,
              nl,
              void 0,
              u,
              h
            );
          for (S in u)
            h = u[S], g = a[S], !u.hasOwnProperty(S) || h === g || h === void 0 && g === void 0 || jc(
              l,
              t,
              S,
              h,
              u,
              g
            );
          return;
        }
    }
    for (var v in a)
      h = a[v], a.hasOwnProperty(v) && h != null && !u.hasOwnProperty(v) && el(l, t, v, null, u, h);
    for (z in u)
      h = u[z], g = a[z], !u.hasOwnProperty(z) || h === g || h == null && g == null || el(l, t, z, h, u, g);
  }
  function Cm(l) {
    switch (l) {
      case "css":
      case "script":
      case "font":
      case "img":
      case "image":
      case "input":
      case "link":
        return !0;
      default:
        return !1;
    }
  }
  function oy() {
    if (typeof performance.getEntriesByType == "function") {
      for (var l = 0, t = 0, a = performance.getEntriesByType("resource"), u = 0; u < a.length; u++) {
        var e = a[u], n = e.transferSize, f = e.initiatorType, c = e.duration;
        if (n && c && Cm(f)) {
          for (f = 0, c = e.responseEnd, u += 1; u < a.length; u++) {
            var i = a[u], o = i.startTime;
            if (o > c) break;
            var S = i.transferSize, z = i.initiatorType;
            S && Cm(z) && (i = i.responseEnd, f += S * (i < c ? 1 : (c - o) / (i - o)));
          }
          if (--u, t += 8 * (n + f) / (e.duration / 1e3), l++, 10 < l) break;
        }
      }
      if (0 < l) return t / l / 1e6;
    }
    return navigator.connection && (l = navigator.connection.downlink, typeof l == "number") ? l : 5;
  }
  var Zc = null, Vc = null;
  function On(l) {
    return l.nodeType === 9 ? l : l.ownerDocument;
  }
  function qm(l) {
    switch (l) {
      case "http://www.w3.org/2000/svg":
        return 1;
      case "http://www.w3.org/1998/Math/MathML":
        return 2;
      default:
        return 0;
    }
  }
  function Bm(l, t) {
    if (l === 0)
      switch (t) {
        case "svg":
          return 1;
        case "math":
          return 2;
        default:
          return 0;
      }
    return l === 1 && t === "foreignObject" ? 0 : l;
  }
  function Kc(l, t) {
    return l === "textarea" || l === "noscript" || typeof t.children == "string" || typeof t.children == "number" || typeof t.children == "bigint" || typeof t.dangerouslySetInnerHTML == "object" && t.dangerouslySetInnerHTML !== null && t.dangerouslySetInnerHTML.__html != null;
  }
  var xc = null;
  function hy() {
    var l = window.event;
    return l && l.type === "popstate" ? l === xc ? !1 : (xc = l, !0) : (xc = null, !1);
  }
  var Ym = typeof setTimeout == "function" ? setTimeout : void 0, gy = typeof clearTimeout == "function" ? clearTimeout : void 0, Gm = typeof Promise == "function" ? Promise : void 0, Sy = typeof queueMicrotask == "function" ? queueMicrotask : typeof Gm < "u" ? function(l) {
    return Gm.resolve(null).then(l).catch(by);
  } : Ym;
  function by(l) {
    setTimeout(function() {
      throw l;
    });
  }
  function ha(l) {
    return l === "head";
  }
  function Xm(l, t) {
    var a = t, u = 0;
    do {
      var e = a.nextSibling;
      if (l.removeChild(a), e && e.nodeType === 8)
        if (a = e.data, a === "/$" || a === "/&") {
          if (u === 0) {
            l.removeChild(e), _u(t);
            return;
          }
          u--;
        } else if (a === "$" || a === "$?" || a === "$~" || a === "$!" || a === "&")
          u++;
        else if (a === "html")
          de(l.ownerDocument.documentElement);
        else if (a === "head") {
          a = l.ownerDocument.head, de(a);
          for (var n = a.firstChild; n; ) {
            var f = n.nextSibling, c = n.nodeName;
            n[Nu] || c === "SCRIPT" || c === "STYLE" || c === "LINK" && n.rel.toLowerCase() === "stylesheet" || a.removeChild(n), n = f;
          }
        } else
          a === "body" && de(l.ownerDocument.body);
      a = e;
    } while (a);
    _u(t);
  }
  function Qm(l, t) {
    var a = l;
    l = 0;
    do {
      var u = a.nextSibling;
      if (a.nodeType === 1 ? t ? (a._stashedDisplay = a.style.display, a.style.display = "none") : (a.style.display = a._stashedDisplay || "", a.getAttribute("style") === "" && a.removeAttribute("style")) : a.nodeType === 3 && (t ? (a._stashedText = a.nodeValue, a.nodeValue = "") : a.nodeValue = a._stashedText || ""), u && u.nodeType === 8)
        if (a = u.data, a === "/$") {
          if (l === 0) break;
          l--;
        } else
          a !== "$" && a !== "$?" && a !== "$~" && a !== "$!" || l++;
      a = u;
    } while (a);
  }
  function Lc(l) {
    var t = l.firstChild;
    for (t && t.nodeType === 10 && (t = t.nextSibling); t; ) {
      var a = t;
      switch (t = t.nextSibling, a.nodeName) {
        case "HTML":
        case "HEAD":
        case "BODY":
          Lc(a), $n(a);
          continue;
        case "SCRIPT":
        case "STYLE":
          continue;
        case "LINK":
          if (a.rel.toLowerCase() === "stylesheet") continue;
      }
      l.removeChild(a);
    }
  }
  function ry(l, t, a, u) {
    for (; l.nodeType === 1; ) {
      var e = a;
      if (l.nodeName.toLowerCase() !== t.toLowerCase()) {
        if (!u && (l.nodeName !== "INPUT" || l.type !== "hidden"))
          break;
      } else if (u) {
        if (!l[Nu])
          switch (t) {
            case "meta":
              if (!l.hasAttribute("itemprop")) break;
              return l;
            case "link":
              if (n = l.getAttribute("rel"), n === "stylesheet" && l.hasAttribute("data-precedence"))
                break;
              if (n !== e.rel || l.getAttribute("href") !== (e.href == null || e.href === "" ? null : e.href) || l.getAttribute("crossorigin") !== (e.crossOrigin == null ? null : e.crossOrigin) || l.getAttribute("title") !== (e.title == null ? null : e.title))
                break;
              return l;
            case "style":
              if (l.hasAttribute("data-precedence")) break;
              return l;
            case "script":
              if (n = l.getAttribute("src"), (n !== (e.src == null ? null : e.src) || l.getAttribute("type") !== (e.type == null ? null : e.type) || l.getAttribute("crossorigin") !== (e.crossOrigin == null ? null : e.crossOrigin)) && n && l.hasAttribute("async") && !l.hasAttribute("itemprop"))
                break;
              return l;
            default:
              return l;
          }
      } else if (t === "input" && l.type === "hidden") {
        var n = e.name == null ? null : "" + e.name;
        if (e.type === "hidden" && l.getAttribute("name") === n)
          return l;
      } else return l;
      if (l = rt(l.nextSibling), l === null) break;
    }
    return null;
  }
  function Ey(l, t, a) {
    if (t === "") return null;
    for (; l.nodeType !== 3; )
      if ((l.nodeType !== 1 || l.nodeName !== "INPUT" || l.type !== "hidden") && !a || (l = rt(l.nextSibling), l === null)) return null;
    return l;
  }
  function jm(l, t) {
    for (; l.nodeType !== 8; )
      if ((l.nodeType !== 1 || l.nodeName !== "INPUT" || l.type !== "hidden") && !t || (l = rt(l.nextSibling), l === null)) return null;
    return l;
  }
  function Jc(l) {
    return l.data === "$?" || l.data === "$~";
  }
  function wc(l) {
    return l.data === "$!" || l.data === "$?" && l.ownerDocument.readyState !== "loading";
  }
  function zy(l, t) {
    var a = l.ownerDocument;
    if (l.data === "$~") l._reactRetry = t;
    else if (l.data !== "$?" || a.readyState !== "loading")
      t();
    else {
      var u = function() {
        t(), a.removeEventListener("DOMContentLoaded", u);
      };
      a.addEventListener("DOMContentLoaded", u), l._reactRetry = u;
    }
  }
  function rt(l) {
    for (; l != null; l = l.nextSibling) {
      var t = l.nodeType;
      if (t === 1 || t === 3) break;
      if (t === 8) {
        if (t = l.data, t === "$" || t === "$!" || t === "$?" || t === "$~" || t === "&" || t === "F!" || t === "F")
          break;
        if (t === "/$" || t === "/&") return null;
      }
    }
    return l;
  }
  var Wc = null;
  function Zm(l) {
    l = l.nextSibling;
    for (var t = 0; l; ) {
      if (l.nodeType === 8) {
        var a = l.data;
        if (a === "/$" || a === "/&") {
          if (t === 0)
            return rt(l.nextSibling);
          t--;
        } else
          a !== "$" && a !== "$!" && a !== "$?" && a !== "$~" && a !== "&" || t++;
      }
      l = l.nextSibling;
    }
    return null;
  }
  function Vm(l) {
    l = l.previousSibling;
    for (var t = 0; l; ) {
      if (l.nodeType === 8) {
        var a = l.data;
        if (a === "$" || a === "$!" || a === "$?" || a === "$~" || a === "&") {
          if (t === 0) return l;
          t--;
        } else a !== "/$" && a !== "/&" || t++;
      }
      l = l.previousSibling;
    }
    return null;
  }
  function Km(l, t, a) {
    switch (t = On(a), l) {
      case "html":
        if (l = t.documentElement, !l) throw Error(d(452));
        return l;
      case "head":
        if (l = t.head, !l) throw Error(d(453));
        return l;
      case "body":
        if (l = t.body, !l) throw Error(d(454));
        return l;
      default:
        throw Error(d(451));
    }
  }
  function de(l) {
    for (var t = l.attributes; t.length; )
      l.removeAttributeNode(t[0]);
    $n(l);
  }
  var Et = /* @__PURE__ */ new Map(), xm = /* @__PURE__ */ new Set();
  function Mn(l) {
    return typeof l.getRootNode == "function" ? l.getRootNode() : l.nodeType === 9 ? l : l.ownerDocument;
  }
  var $t = M.d;
  M.d = {
    f: Ty,
    r: Ay,
    D: _y,
    C: Oy,
    L: My,
    m: Uy,
    X: py,
    S: Dy,
    M: Ny
  };
  function Ty() {
    var l = $t.f(), t = Sn();
    return l || t;
  }
  function Ay(l) {
    var t = Ka(l);
    t !== null && t.tag === 5 && t.type === "form" ? c0(t) : $t.r(l);
  }
  var zu = typeof document > "u" ? null : document;
  function Lm(l, t, a) {
    var u = zu;
    if (u && typeof t == "string" && t) {
      var e = dt(t);
      e = 'link[rel="' + l + '"][href="' + e + '"]', typeof a == "string" && (e += '[crossorigin="' + a + '"]'), xm.has(e) || (xm.add(e), l = { rel: l, crossOrigin: a, href: t }, u.querySelector(e) === null && (t = u.createElement("link"), Xl(t, "link", l), Nl(t), u.head.appendChild(t)));
    }
  }
  function _y(l) {
    $t.D(l), Lm("dns-prefetch", l, null);
  }
  function Oy(l, t) {
    $t.C(l, t), Lm("preconnect", l, t);
  }
  function My(l, t, a) {
    $t.L(l, t, a);
    var u = zu;
    if (u && l && t) {
      var e = 'link[rel="preload"][as="' + dt(t) + '"]';
      t === "image" && a && a.imageSrcSet ? (e += '[imagesrcset="' + dt(
        a.imageSrcSet
      ) + '"]', typeof a.imageSizes == "string" && (e += '[imagesizes="' + dt(
        a.imageSizes
      ) + '"]')) : e += '[href="' + dt(l) + '"]';
      var n = e;
      switch (t) {
        case "style":
          n = Tu(l);
          break;
        case "script":
          n = Au(l);
      }
      Et.has(n) || (l = H(
        {
          rel: "preload",
          href: t === "image" && a && a.imageSrcSet ? void 0 : l,
          as: t
        },
        a
      ), Et.set(n, l), u.querySelector(e) !== null || t === "style" && u.querySelector(ye(n)) || t === "script" && u.querySelector(oe(n)) || (t = u.createElement("link"), Xl(t, "link", l), Nl(t), u.head.appendChild(t)));
    }
  }
  function Uy(l, t) {
    $t.m(l, t);
    var a = zu;
    if (a && l) {
      var u = t && typeof t.as == "string" ? t.as : "script", e = 'link[rel="modulepreload"][as="' + dt(u) + '"][href="' + dt(l) + '"]', n = e;
      switch (u) {
        case "audioworklet":
        case "paintworklet":
        case "serviceworker":
        case "sharedworker":
        case "worker":
        case "script":
          n = Au(l);
      }
      if (!Et.has(n) && (l = H({ rel: "modulepreload", href: l }, t), Et.set(n, l), a.querySelector(e) === null)) {
        switch (u) {
          case "audioworklet":
          case "paintworklet":
          case "serviceworker":
          case "sharedworker":
          case "worker":
          case "script":
            if (a.querySelector(oe(n)))
              return;
        }
        u = a.createElement("link"), Xl(u, "link", l), Nl(u), a.head.appendChild(u);
      }
    }
  }
  function Dy(l, t, a) {
    $t.S(l, t, a);
    var u = zu;
    if (u && l) {
      var e = xa(u).hoistableStyles, n = Tu(l);
      t = t || "default";
      var f = e.get(n);
      if (!f) {
        var c = { loading: 0, preload: null };
        if (f = u.querySelector(
          ye(n)
        ))
          c.loading = 5;
        else {
          l = H(
            { rel: "stylesheet", href: l, "data-precedence": t },
            a
          ), (a = Et.get(n)) && $c(l, a);
          var i = f = u.createElement("link");
          Nl(i), Xl(i, "link", l), i._p = new Promise(function(o, S) {
            i.onload = o, i.onerror = S;
          }), i.addEventListener("load", function() {
            c.loading |= 1;
          }), i.addEventListener("error", function() {
            c.loading |= 2;
          }), c.loading |= 4, Un(f, t, u);
        }
        f = {
          type: "stylesheet",
          instance: f,
          count: 1,
          state: c
        }, e.set(n, f);
      }
    }
  }
  function py(l, t) {
    $t.X(l, t);
    var a = zu;
    if (a && l) {
      var u = xa(a).hoistableScripts, e = Au(l), n = u.get(e);
      n || (n = a.querySelector(oe(e)), n || (l = H({ src: l, async: !0 }, t), (t = Et.get(e)) && kc(l, t), n = a.createElement("script"), Nl(n), Xl(n, "link", l), a.head.appendChild(n)), n = {
        type: "script",
        instance: n,
        count: 1,
        state: null
      }, u.set(e, n));
    }
  }
  function Ny(l, t) {
    $t.M(l, t);
    var a = zu;
    if (a && l) {
      var u = xa(a).hoistableScripts, e = Au(l), n = u.get(e);
      n || (n = a.querySelector(oe(e)), n || (l = H({ src: l, async: !0, type: "module" }, t), (t = Et.get(e)) && kc(l, t), n = a.createElement("script"), Nl(n), Xl(n, "link", l), a.head.appendChild(n)), n = {
        type: "script",
        instance: n,
        count: 1,
        state: null
      }, u.set(e, n));
    }
  }
  function Jm(l, t, a, u) {
    var e = (e = V.current) ? Mn(e) : null;
    if (!e) throw Error(d(446));
    switch (l) {
      case "meta":
      case "title":
        return null;
      case "style":
        return typeof a.precedence == "string" && typeof a.href == "string" ? (t = Tu(a.href), a = xa(
          e
        ).hoistableStyles, u = a.get(t), u || (u = {
          type: "style",
          instance: null,
          count: 0,
          state: null
        }, a.set(t, u)), u) : { type: "void", instance: null, count: 0, state: null };
      case "link":
        if (a.rel === "stylesheet" && typeof a.href == "string" && typeof a.precedence == "string") {
          l = Tu(a.href);
          var n = xa(
            e
          ).hoistableStyles, f = n.get(l);
          if (f || (e = e.ownerDocument || e, f = {
            type: "stylesheet",
            instance: null,
            count: 0,
            state: { loading: 0, preload: null }
          }, n.set(l, f), (n = e.querySelector(
            ye(l)
          )) && !n._p && (f.instance = n, f.state.loading = 5), Et.has(l) || (a = {
            rel: "preload",
            as: "style",
            href: a.href,
            crossOrigin: a.crossOrigin,
            integrity: a.integrity,
            media: a.media,
            hrefLang: a.hrefLang,
            referrerPolicy: a.referrerPolicy
          }, Et.set(l, a), n || Hy(
            e,
            l,
            a,
            f.state
          ))), t && u === null)
            throw Error(d(528, ""));
          return f;
        }
        if (t && u !== null)
          throw Error(d(529, ""));
        return null;
      case "script":
        return t = a.async, a = a.src, typeof a == "string" && t && typeof t != "function" && typeof t != "symbol" ? (t = Au(a), a = xa(
          e
        ).hoistableScripts, u = a.get(t), u || (u = {
          type: "script",
          instance: null,
          count: 0,
          state: null
        }, a.set(t, u)), u) : { type: "void", instance: null, count: 0, state: null };
      default:
        throw Error(d(444, l));
    }
  }
  function Tu(l) {
    return 'href="' + dt(l) + '"';
  }
  function ye(l) {
    return 'link[rel="stylesheet"][' + l + "]";
  }
  function wm(l) {
    return H({}, l, {
      "data-precedence": l.precedence,
      precedence: null
    });
  }
  function Hy(l, t, a, u) {
    l.querySelector('link[rel="preload"][as="style"][' + t + "]") ? u.loading = 1 : (t = l.createElement("link"), u.preload = t, t.addEventListener("load", function() {
      return u.loading |= 1;
    }), t.addEventListener("error", function() {
      return u.loading |= 2;
    }), Xl(t, "link", a), Nl(t), l.head.appendChild(t));
  }
  function Au(l) {
    return '[src="' + dt(l) + '"]';
  }
  function oe(l) {
    return "script[async]" + l;
  }
  function Wm(l, t, a) {
    if (t.count++, t.instance === null)
      switch (t.type) {
        case "style":
          var u = l.querySelector(
            'style[data-href~="' + dt(a.href) + '"]'
          );
          if (u)
            return t.instance = u, Nl(u), u;
          var e = H({}, a, {
            "data-href": a.href,
            "data-precedence": a.precedence,
            href: null,
            precedence: null
          });
          return u = (l.ownerDocument || l).createElement(
            "style"
          ), Nl(u), Xl(u, "style", e), Un(u, a.precedence, l), t.instance = u;
        case "stylesheet":
          e = Tu(a.href);
          var n = l.querySelector(
            ye(e)
          );
          if (n)
            return t.state.loading |= 4, t.instance = n, Nl(n), n;
          u = wm(a), (e = Et.get(e)) && $c(u, e), n = (l.ownerDocument || l).createElement("link"), Nl(n);
          var f = n;
          return f._p = new Promise(function(c, i) {
            f.onload = c, f.onerror = i;
          }), Xl(n, "link", u), t.state.loading |= 4, Un(n, a.precedence, l), t.instance = n;
        case "script":
          return n = Au(a.src), (e = l.querySelector(
            oe(n)
          )) ? (t.instance = e, Nl(e), e) : (u = a, (e = Et.get(n)) && (u = H({}, a), kc(u, e)), l = l.ownerDocument || l, e = l.createElement("script"), Nl(e), Xl(e, "link", u), l.head.appendChild(e), t.instance = e);
        case "void":
          return null;
        default:
          throw Error(d(443, t.type));
      }
    else
      t.type === "stylesheet" && (t.state.loading & 4) === 0 && (u = t.instance, t.state.loading |= 4, Un(u, a.precedence, l));
    return t.instance;
  }
  function Un(l, t, a) {
    for (var u = a.querySelectorAll(
      'link[rel="stylesheet"][data-precedence],style[data-precedence]'
    ), e = u.length ? u[u.length - 1] : null, n = e, f = 0; f < u.length; f++) {
      var c = u[f];
      if (c.dataset.precedence === t) n = c;
      else if (n !== e) break;
    }
    n ? n.parentNode.insertBefore(l, n.nextSibling) : (t = a.nodeType === 9 ? a.head : a, t.insertBefore(l, t.firstChild));
  }
  function $c(l, t) {
    l.crossOrigin == null && (l.crossOrigin = t.crossOrigin), l.referrerPolicy == null && (l.referrerPolicy = t.referrerPolicy), l.title == null && (l.title = t.title);
  }
  function kc(l, t) {
    l.crossOrigin == null && (l.crossOrigin = t.crossOrigin), l.referrerPolicy == null && (l.referrerPolicy = t.referrerPolicy), l.integrity == null && (l.integrity = t.integrity);
  }
  var Dn = null;
  function $m(l, t, a) {
    if (Dn === null) {
      var u = /* @__PURE__ */ new Map(), e = Dn = /* @__PURE__ */ new Map();
      e.set(a, u);
    } else
      e = Dn, u = e.get(a), u || (u = /* @__PURE__ */ new Map(), e.set(a, u));
    if (u.has(l)) return u;
    for (u.set(l, null), a = a.getElementsByTagName(l), e = 0; e < a.length; e++) {
      var n = a[e];
      if (!(n[Nu] || n[ql] || l === "link" && n.getAttribute("rel") === "stylesheet") && n.namespaceURI !== "http://www.w3.org/2000/svg") {
        var f = n.getAttribute(t) || "";
        f = l + f;
        var c = u.get(f);
        c ? c.push(n) : u.set(f, [n]);
      }
    }
    return u;
  }
  function km(l, t, a) {
    l = l.ownerDocument || l, l.head.insertBefore(
      a,
      t === "title" ? l.querySelector("head > title") : null
    );
  }
  function Ry(l, t, a) {
    if (a === 1 || t.itemProp != null) return !1;
    switch (l) {
      case "meta":
      case "title":
        return !0;
      case "style":
        if (typeof t.precedence != "string" || typeof t.href != "string" || t.href === "")
          break;
        return !0;
      case "link":
        if (typeof t.rel != "string" || typeof t.href != "string" || t.href === "" || t.onLoad || t.onError)
          break;
        return t.rel === "stylesheet" ? (l = t.disabled, typeof t.precedence == "string" && l == null) : !0;
      case "script":
        if (t.async && typeof t.async != "function" && typeof t.async != "symbol" && !t.onLoad && !t.onError && t.src && typeof t.src == "string")
          return !0;
    }
    return !1;
  }
  function Fm(l) {
    return !(l.type === "stylesheet" && (l.state.loading & 3) === 0);
  }
  function Cy(l, t, a, u) {
    if (a.type === "stylesheet" && (typeof u.media != "string" || matchMedia(u.media).matches !== !1) && (a.state.loading & 4) === 0) {
      if (a.instance === null) {
        var e = Tu(u.href), n = t.querySelector(
          ye(e)
        );
        if (n) {
          t = n._p, t !== null && typeof t == "object" && typeof t.then == "function" && (l.count++, l = pn.bind(l), t.then(l, l)), a.state.loading |= 4, a.instance = n, Nl(n);
          return;
        }
        n = t.ownerDocument || t, u = wm(u), (e = Et.get(e)) && $c(u, e), n = n.createElement("link"), Nl(n);
        var f = n;
        f._p = new Promise(function(c, i) {
          f.onload = c, f.onerror = i;
        }), Xl(n, "link", u), a.instance = n;
      }
      l.stylesheets === null && (l.stylesheets = /* @__PURE__ */ new Map()), l.stylesheets.set(a, t), (t = a.state.preload) && (a.state.loading & 3) === 0 && (l.count++, a = pn.bind(l), t.addEventListener("load", a), t.addEventListener("error", a));
    }
  }
  var Fc = 0;
  function qy(l, t) {
    return l.stylesheets && l.count === 0 && Hn(l, l.stylesheets), 0 < l.count || 0 < l.imgCount ? function(a) {
      var u = setTimeout(function() {
        if (l.stylesheets && Hn(l, l.stylesheets), l.unsuspend) {
          var n = l.unsuspend;
          l.unsuspend = null, n();
        }
      }, 6e4 + t);
      0 < l.imgBytes && Fc === 0 && (Fc = 62500 * oy());
      var e = setTimeout(
        function() {
          if (l.waitingForImages = !1, l.count === 0 && (l.stylesheets && Hn(l, l.stylesheets), l.unsuspend)) {
            var n = l.unsuspend;
            l.unsuspend = null, n();
          }
        },
        (l.imgBytes > Fc ? 50 : 800) + t
      );
      return l.unsuspend = a, function() {
        l.unsuspend = null, clearTimeout(u), clearTimeout(e);
      };
    } : null;
  }
  function pn() {
    if (this.count--, this.count === 0 && (this.imgCount === 0 || !this.waitingForImages)) {
      if (this.stylesheets) Hn(this, this.stylesheets);
      else if (this.unsuspend) {
        var l = this.unsuspend;
        this.unsuspend = null, l();
      }
    }
  }
  var Nn = null;
  function Hn(l, t) {
    l.stylesheets = null, l.unsuspend !== null && (l.count++, Nn = /* @__PURE__ */ new Map(), t.forEach(By, l), Nn = null, pn.call(l));
  }
  function By(l, t) {
    if (!(t.state.loading & 4)) {
      var a = Nn.get(l);
      if (a) var u = a.get(null);
      else {
        a = /* @__PURE__ */ new Map(), Nn.set(l, a);
        for (var e = l.querySelectorAll(
          "link[data-precedence],style[data-precedence]"
        ), n = 0; n < e.length; n++) {
          var f = e[n];
          (f.nodeName === "LINK" || f.getAttribute("media") !== "not all") && (a.set(f.dataset.precedence, f), u = f);
        }
        u && a.set(null, u);
      }
      e = t.instance, f = e.getAttribute("data-precedence"), n = a.get(f) || u, n === u && a.set(null, e), a.set(f, e), this.count++, u = pn.bind(this), e.addEventListener("load", u), e.addEventListener("error", u), n ? n.parentNode.insertBefore(e, n.nextSibling) : (l = l.nodeType === 9 ? l.head : l, l.insertBefore(e, l.firstChild)), t.state.loading |= 4;
    }
  }
  var he = {
    $$typeof: pl,
    Provider: null,
    Consumer: null,
    _currentValue: Y,
    _currentValue2: Y,
    _threadCount: 0
  };
  function Yy(l, t, a, u, e, n, f, c, i) {
    this.tag = 1, this.containerInfo = l, this.pingCache = this.current = this.pendingChildren = null, this.timeoutHandle = -1, this.callbackNode = this.next = this.pendingContext = this.context = this.cancelPendingCommit = null, this.callbackPriority = 0, this.expirationTimes = Ln(-1), this.entangledLanes = this.shellSuspendCounter = this.errorRecoveryDisabledLanes = this.expiredLanes = this.warmLanes = this.pingedLanes = this.suspendedLanes = this.pendingLanes = 0, this.entanglements = Ln(0), this.hiddenUpdates = Ln(null), this.identifierPrefix = u, this.onUncaughtError = e, this.onCaughtError = n, this.onRecoverableError = f, this.pooledCache = null, this.pooledCacheLanes = 0, this.formState = i, this.incompleteTransitions = /* @__PURE__ */ new Map();
  }
  function Im(l, t, a, u, e, n, f, c, i, o, S, z) {
    return l = new Yy(
      l,
      t,
      a,
      f,
      i,
      o,
      S,
      z,
      c
    ), t = 1, n === !0 && (t |= 24), n = et(3, null, null, t), l.current = n, n.stateNode = l, t = Nf(), t.refCount++, l.pooledCache = t, t.refCount++, n.memoizedState = {
      element: u,
      isDehydrated: a,
      cache: t
    }, qf(n), l;
  }
  function Pm(l) {
    return l ? (l = lu, l) : lu;
  }
  function lv(l, t, a, u, e, n) {
    e = Pm(e), u.context === null ? u.context = e : u.pendingContext = e, u = ea(t), u.payload = { element: a }, n = n === void 0 ? null : n, n !== null && (u.callback = n), a = na(l, u, t), a !== null && (Il(a, l, t), wu(a, l, t));
  }
  function tv(l, t) {
    if (l = l.memoizedState, l !== null && l.dehydrated !== null) {
      var a = l.retryLane;
      l.retryLane = a !== 0 && a < t ? a : t;
    }
  }
  function Ic(l, t) {
    tv(l, t), (l = l.alternate) && tv(l, t);
  }
  function av(l) {
    if (l.tag === 13 || l.tag === 31) {
      var t = Da(l, 67108864);
      t !== null && Il(t, l, 67108864), Ic(l, 67108864);
    }
  }
  function uv(l) {
    if (l.tag === 13 || l.tag === 31) {
      var t = st();
      t = Jn(t);
      var a = Da(l, t);
      a !== null && Il(a, l, t), Ic(l, t);
    }
  }
  var Rn = !0;
  function Gy(l, t, a, u) {
    var e = r.T;
    r.T = null;
    var n = M.p;
    try {
      M.p = 2, Pc(l, t, a, u);
    } finally {
      M.p = n, r.T = e;
    }
  }
  function Xy(l, t, a, u) {
    var e = r.T;
    r.T = null;
    var n = M.p;
    try {
      M.p = 8, Pc(l, t, a, u);
    } finally {
      M.p = n, r.T = e;
    }
  }
  function Pc(l, t, a, u) {
    if (Rn) {
      var e = li(u);
      if (e === null)
        Qc(
          l,
          t,
          u,
          Cn,
          a
        ), nv(l, u);
      else if (jy(
        e,
        l,
        t,
        a,
        u
      ))
        u.stopPropagation();
      else if (nv(l, u), t & 4 && -1 < Qy.indexOf(l)) {
        for (; e !== null; ) {
          var n = Ka(e);
          if (n !== null)
            switch (n.tag) {
              case 3:
                if (n = n.stateNode, n.current.memoizedState.isDehydrated) {
                  var f = Aa(n.pendingLanes);
                  if (f !== 0) {
                    var c = n;
                    for (c.pendingLanes |= 2, c.entangledLanes |= 2; f; ) {
                      var i = 1 << 31 - at(f);
                      c.entanglements[1] |= i, f &= ~i;
                    }
                    Nt(n), (I & 6) === 0 && (hn = lt() + 500, se(0));
                  }
                }
                break;
              case 31:
              case 13:
                c = Da(n, 2), c !== null && Il(c, n, 2), Sn(), Ic(n, 2);
            }
          if (n = li(u), n === null && Qc(
            l,
            t,
            u,
            Cn,
            a
          ), n === e) break;
          e = n;
        }
        e !== null && u.stopPropagation();
      } else
        Qc(
          l,
          t,
          u,
          null,
          a
        );
    }
  }
  function li(l) {
    return l = tf(l), ti(l);
  }
  var Cn = null;
  function ti(l) {
    if (Cn = null, l = Va(l), l !== null) {
      var t = Rl(l);
      if (t === null) l = null;
      else {
        var a = t.tag;
        if (a === 13) {
          if (l = gl(t), l !== null) return l;
          l = null;
        } else if (a === 31) {
          if (l = sl(t), l !== null) return l;
          l = null;
        } else if (a === 3) {
          if (t.stateNode.current.memoizedState.isDehydrated)
            return t.tag === 3 ? t.stateNode.containerInfo : null;
          l = null;
        } else t !== l && (l = null);
      }
    }
    return Cn = l, null;
  }
  function ev(l) {
    switch (l) {
      case "beforetoggle":
      case "cancel":
      case "click":
      case "close":
      case "contextmenu":
      case "copy":
      case "cut":
      case "auxclick":
      case "dblclick":
      case "dragend":
      case "dragstart":
      case "drop":
      case "focusin":
      case "focusout":
      case "input":
      case "invalid":
      case "keydown":
      case "keypress":
      case "keyup":
      case "mousedown":
      case "mouseup":
      case "paste":
      case "pause":
      case "play":
      case "pointercancel":
      case "pointerdown":
      case "pointerup":
      case "ratechange":
      case "reset":
      case "resize":
      case "seeked":
      case "submit":
      case "toggle":
      case "touchcancel":
      case "touchend":
      case "touchstart":
      case "volumechange":
      case "change":
      case "selectionchange":
      case "textInput":
      case "compositionstart":
      case "compositionend":
      case "compositionupdate":
      case "beforeblur":
      case "afterblur":
      case "beforeinput":
      case "blur":
      case "fullscreenchange":
      case "focus":
      case "hashchange":
      case "popstate":
      case "select":
      case "selectstart":
        return 2;
      case "drag":
      case "dragenter":
      case "dragexit":
      case "dragleave":
      case "dragover":
      case "mousemove":
      case "mouseout":
      case "mouseover":
      case "pointermove":
      case "pointerout":
      case "pointerover":
      case "scroll":
      case "touchmove":
      case "wheel":
      case "mouseenter":
      case "mouseleave":
      case "pointerenter":
      case "pointerleave":
        return 8;
      case "message":
        switch (_v()) {
          case di:
            return 2;
          case yi:
            return 8;
          case ze:
          case Ov:
            return 32;
          case oi:
            return 268435456;
          default:
            return 32;
        }
      default:
        return 32;
    }
  }
  var ai = !1, ga = null, Sa = null, ba = null, ge = /* @__PURE__ */ new Map(), Se = /* @__PURE__ */ new Map(), ra = [], Qy = "mousedown mouseup touchcancel touchend touchstart auxclick dblclick pointercancel pointerdown pointerup dragend dragstart drop compositionend compositionstart keydown keypress keyup input textInput copy cut paste click change contextmenu reset".split(
    " "
  );
  function nv(l, t) {
    switch (l) {
      case "focusin":
      case "focusout":
        ga = null;
        break;
      case "dragenter":
      case "dragleave":
        Sa = null;
        break;
      case "mouseover":
      case "mouseout":
        ba = null;
        break;
      case "pointerover":
      case "pointerout":
        ge.delete(t.pointerId);
        break;
      case "gotpointercapture":
      case "lostpointercapture":
        Se.delete(t.pointerId);
    }
  }
  function be(l, t, a, u, e, n) {
    return l === null || l.nativeEvent !== n ? (l = {
      blockedOn: t,
      domEventName: a,
      eventSystemFlags: u,
      nativeEvent: n,
      targetContainers: [e]
    }, t !== null && (t = Ka(t), t !== null && av(t)), l) : (l.eventSystemFlags |= u, t = l.targetContainers, e !== null && t.indexOf(e) === -1 && t.push(e), l);
  }
  function jy(l, t, a, u, e) {
    switch (t) {
      case "focusin":
        return ga = be(
          ga,
          l,
          t,
          a,
          u,
          e
        ), !0;
      case "dragenter":
        return Sa = be(
          Sa,
          l,
          t,
          a,
          u,
          e
        ), !0;
      case "mouseover":
        return ba = be(
          ba,
          l,
          t,
          a,
          u,
          e
        ), !0;
      case "pointerover":
        var n = e.pointerId;
        return ge.set(
          n,
          be(
            ge.get(n) || null,
            l,
            t,
            a,
            u,
            e
          )
        ), !0;
      case "gotpointercapture":
        return n = e.pointerId, Se.set(
          n,
          be(
            Se.get(n) || null,
            l,
            t,
            a,
            u,
            e
          )
        ), !0;
    }
    return !1;
  }
  function fv(l) {
    var t = Va(l.target);
    if (t !== null) {
      var a = Rl(t);
      if (a !== null) {
        if (t = a.tag, t === 13) {
          if (t = gl(a), t !== null) {
            l.blockedOn = t, Ei(l.priority, function() {
              uv(a);
            });
            return;
          }
        } else if (t === 31) {
          if (t = sl(a), t !== null) {
            l.blockedOn = t, Ei(l.priority, function() {
              uv(a);
            });
            return;
          }
        } else if (t === 3 && a.stateNode.current.memoizedState.isDehydrated) {
          l.blockedOn = a.tag === 3 ? a.stateNode.containerInfo : null;
          return;
        }
      }
    }
    l.blockedOn = null;
  }
  function qn(l) {
    if (l.blockedOn !== null) return !1;
    for (var t = l.targetContainers; 0 < t.length; ) {
      var a = li(l.nativeEvent);
      if (a === null) {
        a = l.nativeEvent;
        var u = new a.constructor(
          a.type,
          a
        );
        lf = u, a.target.dispatchEvent(u), lf = null;
      } else
        return t = Ka(a), t !== null && av(t), l.blockedOn = a, !1;
      t.shift();
    }
    return !0;
  }
  function cv(l, t, a) {
    qn(l) && a.delete(t);
  }
  function Zy() {
    ai = !1, ga !== null && qn(ga) && (ga = null), Sa !== null && qn(Sa) && (Sa = null), ba !== null && qn(ba) && (ba = null), ge.forEach(cv), Se.forEach(cv);
  }
  function Bn(l, t) {
    l.blockedOn === t && (l.blockedOn = null, ai || (ai = !0, _.unstable_scheduleCallback(
      _.unstable_NormalPriority,
      Zy
    )));
  }
  var Yn = null;
  function iv(l) {
    Yn !== l && (Yn = l, _.unstable_scheduleCallback(
      _.unstable_NormalPriority,
      function() {
        Yn === l && (Yn = null);
        for (var t = 0; t < l.length; t += 3) {
          var a = l[t], u = l[t + 1], e = l[t + 2];
          if (typeof u != "function") {
            if (ti(u || a) === null)
              continue;
            break;
          }
          var n = Ka(a);
          n !== null && (l.splice(t, 3), t -= 3, lc(
            n,
            {
              pending: !0,
              data: e,
              method: a.method,
              action: u
            },
            u,
            e
          ));
        }
      }
    ));
  }
  function _u(l) {
    function t(i) {
      return Bn(i, l);
    }
    ga !== null && Bn(ga, l), Sa !== null && Bn(Sa, l), ba !== null && Bn(ba, l), ge.forEach(t), Se.forEach(t);
    for (var a = 0; a < ra.length; a++) {
      var u = ra[a];
      u.blockedOn === l && (u.blockedOn = null);
    }
    for (; 0 < ra.length && (a = ra[0], a.blockedOn === null); )
      fv(a), a.blockedOn === null && ra.shift();
    if (a = (l.ownerDocument || l).$$reactFormReplay, a != null)
      for (u = 0; u < a.length; u += 3) {
        var e = a[u], n = a[u + 1], f = e[Jl] || null;
        if (typeof n == "function")
          f || iv(a);
        else if (f) {
          var c = null;
          if (n && n.hasAttribute("formAction")) {
            if (e = n, f = n[Jl] || null)
              c = f.formAction;
            else if (ti(e) !== null) continue;
          } else c = f.action;
          typeof c == "function" ? a[u + 1] = c : (a.splice(u, 3), u -= 3), iv(a);
        }
      }
  }
  function sv() {
    function l(n) {
      n.canIntercept && n.info === "react-transition" && n.intercept({
        handler: function() {
          return new Promise(function(f) {
            return e = f;
          });
        },
        focusReset: "manual",
        scroll: "manual"
      });
    }
    function t() {
      e !== null && (e(), e = null), u || setTimeout(a, 20);
    }
    function a() {
      if (!u && !navigation.transition) {
        var n = navigation.currentEntry;
        n && n.url != null && navigation.navigate(n.url, {
          state: n.getState(),
          info: "react-transition",
          history: "replace"
        });
      }
    }
    if (typeof navigation == "object") {
      var u = !1, e = null;
      return navigation.addEventListener("navigate", l), navigation.addEventListener("navigatesuccess", t), navigation.addEventListener("navigateerror", t), setTimeout(a, 100), function() {
        u = !0, navigation.removeEventListener("navigate", l), navigation.removeEventListener("navigatesuccess", t), navigation.removeEventListener("navigateerror", t), e !== null && (e(), e = null);
      };
    }
  }
  function ui(l) {
    this._internalRoot = l;
  }
  Gn.prototype.render = ui.prototype.render = function(l) {
    var t = this._internalRoot;
    if (t === null) throw Error(d(409));
    var a = t.current, u = st();
    lv(a, u, l, t, null, null);
  }, Gn.prototype.unmount = ui.prototype.unmount = function() {
    var l = this._internalRoot;
    if (l !== null) {
      this._internalRoot = null;
      var t = l.containerInfo;
      lv(l.current, 2, null, l, null, null), Sn(), t[Za] = null;
    }
  };
  function Gn(l) {
    this._internalRoot = l;
  }
  Gn.prototype.unstable_scheduleHydration = function(l) {
    if (l) {
      var t = ri();
      l = { blockedOn: null, target: l, priority: t };
      for (var a = 0; a < ra.length && t !== 0 && t < ra[a].priority; a++) ;
      ra.splice(a, 0, l), a === 0 && fv(l);
    }
  };
  var mv = il.version;
  if (mv !== "19.2.8")
    throw Error(
      d(
        527,
        mv,
        "19.2.8"
      )
    );
  M.findDOMNode = function(l) {
    var t = l._reactInternals;
    if (t === void 0)
      throw typeof l.render == "function" ? Error(d(188)) : (l = Object.keys(l).join(","), Error(d(268, l)));
    return l = A(t), l = l !== null ? W(l) : null, l = l === null ? null : l.stateNode, l;
  };
  var Vy = {
    bundleType: 0,
    version: "19.2.8",
    rendererPackageName: "react-dom",
    currentDispatcherRef: r,
    reconcilerVersion: "19.2.8"
  };
  if (typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ < "u") {
    var Xn = __REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!Xn.isDisabled && Xn.supportsFiber)
      try {
        Uu = Xn.inject(
          Vy
        ), tt = Xn;
      } catch {
      }
  }
  return re.createRoot = function(l, t) {
    if (!Dl(l)) throw Error(d(299));
    var a = !1, u = "", e = S0, n = b0, f = r0;
    return t != null && (t.unstable_strictMode === !0 && (a = !0), t.identifierPrefix !== void 0 && (u = t.identifierPrefix), t.onUncaughtError !== void 0 && (e = t.onUncaughtError), t.onCaughtError !== void 0 && (n = t.onCaughtError), t.onRecoverableError !== void 0 && (f = t.onRecoverableError)), t = Im(
      l,
      1,
      !1,
      null,
      null,
      a,
      u,
      null,
      e,
      n,
      f,
      sv
    ), l[Za] = t.current, Xc(l), new ui(t);
  }, re.hydrateRoot = function(l, t, a) {
    if (!Dl(l)) throw Error(d(299));
    var u = !1, e = "", n = S0, f = b0, c = r0, i = null;
    return a != null && (a.unstable_strictMode === !0 && (u = !0), a.identifierPrefix !== void 0 && (e = a.identifierPrefix), a.onUncaughtError !== void 0 && (n = a.onUncaughtError), a.onCaughtError !== void 0 && (f = a.onCaughtError), a.onRecoverableError !== void 0 && (c = a.onRecoverableError), a.formState !== void 0 && (i = a.formState)), t = Im(
      l,
      1,
      !0,
      t,
      a ?? null,
      u,
      e,
      i,
      n,
      f,
      c,
      sv
    ), t.context = Pm(null), a = t.current, u = st(), u = Jn(u), e = ea(u), e.callback = null, na(a, e, u), a = u, t.current.lanes = a, pu(t, a), Nt(t), l[Za] = t.current, Xc(l), new Gn(t);
  }, re.version = "19.2.8", re;
}
var bv;
function ky() {
  if (bv) return ni.exports;
  bv = 1;
  function _() {
    if (!(typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ > "u" || typeof __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE != "function"))
      try {
        __REACT_DEVTOOLS_GLOBAL_HOOK__.checkDCE(_);
      } catch (il) {
        console.error(il);
      }
  }
  return _(), ni.exports = $y(), ni.exports;
}
var Fy = ky();
const Iy = () => ({
  id: "",
  name: "",
  baseUrl: "",
  apiKey: "",
  modelsText: "",
  enabled: !0
}), Py = () => ({
  id: "bianfeng",
  name: "边锋网络",
  baseUrl: "https://aimeter.xk-devops.com/v1",
  apiKey: "",
  modelsText: `deepseek-v4.1-flash-official
bf-flash
BF_ULTRA`,
  enabled: !0
});
async function Ou(_, il) {
  const O = await fetch(_, {
    method: "POST",
    headers: { "content-type": "application/json", "x-rule-studio": "1" },
    body: JSON.stringify(il)
  }), d = await O.json().catch(() => ({}));
  return { ok: O.ok, status: O.status, data: d };
}
const rv = (_) => {
  const il = /* @__PURE__ */ new Set();
  for (const O of _.split(/\r?\n/)) {
    const d = O.trim();
    d && il.add(d);
  }
  return [...il];
};
function lo() {
  return p.createElement(
    "svg",
    { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" },
    p.createElement("path", { d: "M12 5v14M5 12h14" })
  );
}
function to() {
  return p.createElement(
    "svg",
    { width: 13, height: 13, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" },
    p.createElement("path", { d: "M3 6h18M8 6V4h8v2m-9 0 1 14h8l1-14" })
  );
}
function ao() {
  const [_, il] = p.useState(null), [O, d] = p.useState(null), [Dl, Rl] = p.useState(""), [gl, sl] = p.useState(!1), [C, A] = p.useState(""), W = p.useRef(void 0), H = (b) => {
    Rl(b), window.clearTimeout(W.current), W.current = window.setTimeout(() => Rl(""), 3200);
  }, F = p.useCallback(async () => {
    try {
      const b = await fetch("/api/providers");
      il(await b.json());
    } catch (b) {
      H("加载配置失败：" + b.message);
    }
  }, []);
  p.useEffect(() => {
    F();
  }, [F]);
  const Zl = (b) => {
    A(""), d(b ? { id: b.id, name: b.name, baseUrl: b.baseUrl, apiKey: "", modelsText: b.models.join(`
`), enabled: b.enabled } : Iy());
  }, Ql = () => {
    A(""), d(Py());
  }, Sl = (b, Z) => ({
    id: b.id,
    name: b.name,
    baseUrl: b.baseUrl,
    apiKey: Z ?? "",
    models: b.models,
    enabled: b.enabled
  }), zt = async () => {
    if (!O || !_) return;
    const b = rv(O.modelsText);
    if (!O.id.trim()) return H("请填写 provider ID");
    if (!O.name.trim()) return H("请填写名称");
    if (!O.baseUrl.trim()) return H("请填写 Base URL");
    if (b.length === 0) return H("至少填写一个模型 ID");
    const Z = _.providers.filter((Ml) => Ml.id !== O.id).map((Ml) => Sl(Ml)), bl = {
      version: 1,
      ..._.default ? { default: _.default } : {},
      providers: [
        ...Z,
        { id: O.id.trim(), name: O.name.trim(), baseUrl: O.baseUrl.trim(), apiKey: O.apiKey, models: b, enabled: O.enabled }
      ]
    };
    sl(!0);
    const Pl = await Ou("/api/providers", bl);
    if (sl(!1), !Pl.ok) return H("保存失败：" + String(Pl.data.message ?? Pl.data.error ?? Pl.status));
    d(null), H("已保存"), F();
  }, Vl = async (b) => {
    if (!_ || !window.confirm(`删除服务商「${b}」？其模型将不可再选择。`)) return;
    const Z = _.providers.filter((yl) => yl.id !== b).map((yl) => Sl(yl)), bl = _.providers.find((yl) => yl.id === b), Pl = _.default && bl?.models.some((yl) => `${b}/${yl}` === _.default);
    sl(!0);
    const Ml = await Ou("/api/providers", {
      version: 1,
      ...Pl || !_.default ? {} : { default: _.default },
      providers: Z
    });
    if (sl(!1), !Ml.ok) return H("删除失败：" + String(Ml.data.message ?? Ml.data.error ?? Ml.status));
    H("已删除"), F();
  }, Mt = async () => {
    if (!O) return;
    A("测试中…");
    const b = await Ou("/api/providers/test", {
      baseUrl: O.baseUrl.trim(),
      ...O.apiKey ? { apiKey: O.apiKey } : {},
      ...O.id ? { providerId: O.id } : {},
      model: rv(O.modelsText)[0]
    });
    if (b.ok) {
      const Z = Array.isArray(b.data.models) ? b.data.models : [];
      A(`连接成功${Z.length > 0 ? `，服务端报告 ${Z.length} 个模型` : ""}`);
    } else
      A("连接失败：" + String(b.data.message ?? b.data.error ?? b.status));
  }, pl = async () => {
    if (!O) return;
    A("拉取中…");
    const b = await Ou("/api/providers/test", {
      baseUrl: O.baseUrl.trim(),
      ...O.apiKey ? { apiKey: O.apiKey } : {},
      ...O.id ? { providerId: O.id } : {}
    });
    if (b.ok && Array.isArray(b.data.models) && b.data.models.length > 0) {
      const Z = b.data.models;
      d({ ...O, modelsText: Z.join(`
`) }), A(`已填入 ${Z.length} 个模型，可再手动增删`);
    } else
      A("拉取失败：" + String(b.data.message ?? "服务端未返回模型清单") + "，请手动填写");
  }, Ll = async (b) => {
    if (!_) return;
    sl(!0);
    const Z = await Ou("/api/providers", {
      version: 1,
      ...b ? { default: b } : {},
      providers: _.providers.map((bl) => Sl(bl))
    });
    if (sl(!1), !Z.ok) return H("设置默认失败：" + String(Z.data.message ?? Z.status));
    H("默认模型已更新"), F();
  }, mt = async (b) => {
    if (!_) return;
    sl(!0);
    const Z = await Ou("/api/providers", {
      version: 1,
      ..._.default ? { default: _.default } : {},
      providers: _.providers.map((bl) => bl.id === b.id ? { ...Sl(bl), enabled: !bl.enabled } : Sl(bl))
    });
    if (sl(!1), !Z.ok) return H("操作失败：" + String(Z.data.message ?? Z.status));
    F();
  }, Cl = (_?.providers ?? []).filter((b) => b.enabled).flatMap((b) => b.models.map((Z) => ({ key: `${b.id}/${Z}`, label: `${b.name} · ${Z}` })));
  return p.createElement(
    "div",
    { className: "settings-host" },
    p.createElement(
      "div",
      { className: "settings-head" },
      p.createElement("h1", null, "服务商与模型"),
      p.createElement(
        "button",
        { className: "s-btn s-btn-gold", onClick: Ql, disabled: gl },
        p.createElement(lo),
        "新增服务商"
      )
    ),
    p.createElement(
      "p",
      { className: "settings-hint" },
      "聊天框与生成管道共用这份配置；apiKey 保存后不再显示，编辑时留空表示保持不变。"
    ),
    _ && _.providers.length === 0 ? p.createElement("div", { className: "settings-empty" }, "还没有配置任何服务商。点右上角「新增服务商」，填好 Base URL 与 API Key 后即可在聊天框使用。") : null,
    p.createElement(
      "div",
      { className: "provider-list" },
      (_?.providers ?? []).map(
        (b) => p.createElement(
          "div",
          { className: "provider-row" + (b.enabled ? "" : " provider-row--off"), key: b.id },
          p.createElement(
            "div",
            { className: "provider-main" },
            p.createElement(
              "div",
              { className: "provider-title" },
              p.createElement("span", { className: "provider-name" }, b.name),
              p.createElement("span", { className: "provider-id" }, b.id),
              b.enabled ? null : p.createElement("span", { className: "provider-badge" }, "已停用")
            ),
            p.createElement("div", { className: "provider-meta" }, b.baseUrl),
            p.createElement(
              "div",
              { className: "provider-meta" },
              `${b.models.length} 个模型：${b.models.join("、")}`,
              b.apiKeyMasked ? `｜Key ${b.apiKeyMasked}` : ""
            )
          ),
          p.createElement(
            "div",
            { className: "provider-actions" },
            p.createElement(
              "label",
              { className: "s-switch", title: b.enabled ? "点击停用" : "点击启用" },
              p.createElement("input", { type: "checkbox", checked: b.enabled, onChange: () => {
                mt(b);
              } }),
              p.createElement("span", null)
            ),
            p.createElement("button", { className: "s-btn", onClick: () => Zl(b) }, "编辑"),
            p.createElement(
              "button",
              { className: "s-btn s-btn-danger", onClick: () => {
                Vl(b.id);
              } },
              p.createElement(to),
              "删除"
            )
          )
        )
      )
    ),
    Cl.length > 0 ? p.createElement(
      "div",
      { className: "default-row" },
      p.createElement("span", { className: "default-label" }, "默认模型"),
      p.createElement(
        "select",
        { value: _?.default ?? "", onChange: (b) => {
          Ll(b.target.value);
        } },
        p.createElement("option", { value: "" }, "（自动：第一个启用的模型）"),
        Cl.map((b) => p.createElement("option", { key: b.key, value: b.key }, b.label))
      )
    ) : null,
    O ? p.createElement(
      "form",
      { className: "provider-form", onSubmit: (b) => {
        b.preventDefault(), zt();
      } },
      p.createElement("h2", null, O.id ? `编辑服务商：${O.id}` : "新增服务商"),
      p.createElement(
        "div",
        { className: "form-grid" },
        p.createElement("label", null, "ID（唯一，英文）"),
        p.createElement("input", { value: O.id, placeholder: "zhipu", disabled: !!O.id, onChange: (b) => d({ ...O, id: b.target.value }) }),
        p.createElement("label", null, "名称"),
        p.createElement("input", { value: O.name, placeholder: "智谱", onChange: (b) => d({ ...O, name: b.target.value }) }),
        p.createElement("label", null, "Base URL"),
        p.createElement("input", { value: O.baseUrl, placeholder: "https://open.bigmodel.cn/api/paas/v4", onChange: (b) => d({ ...O, baseUrl: b.target.value }) }),
        p.createElement("label", null, "API Key"),
        p.createElement("input", { type: "password", value: O.apiKey, placeholder: O.id ? "留空保持不变" : "sk-…", onChange: (b) => d({ ...O, apiKey: b.target.value }) }),
        p.createElement("label", null, "模型清单（一行一个）"),
        p.createElement("textarea", { value: O.modelsText, rows: 5, placeholder: `glm-4.7
glm-4.7-flash`, onChange: (b) => d({ ...O, modelsText: b.target.value }) }),
        p.createElement("label", null, "启用"),
        p.createElement("input", { type: "checkbox", checked: O.enabled, onChange: (b) => d({ ...O, enabled: b.target.checked }) })
      ),
      C ? p.createElement("div", { className: "test-result" }, C) : null,
      p.createElement(
        "div",
        { className: "form-actions" },
        p.createElement("button", { type: "button", className: "s-btn", onClick: () => {
          pl();
        }, disabled: gl }, "拉取模型列表"),
        p.createElement("button", { type: "button", className: "s-btn", onClick: () => {
          Mt();
        }, disabled: gl }, "测试连接"),
        p.createElement("span", { className: "form-spacer" }),
        p.createElement("button", { type: "button", className: "s-btn", onClick: () => d(null), disabled: gl }, "取消"),
        p.createElement("button", { type: "submit", className: "s-btn s-btn-gold", disabled: gl }, "保存")
      )
    ) : null,
    Dl ? p.createElement("div", { className: "s-toast" }, Dl) : null
  );
}
const Ev = /* @__PURE__ */ new WeakMap();
function uo(_, il = {}) {
  const O = Ev.get(_);
  if (O) return { shadowRoot: O.shadowRoot };
  const d = _.shadowRoot ?? _.attachShadow({ mode: "open" });
  if (il.cssUrl && !d.querySelector("link[data-cap]")) {
    const sl = document.createElement("link");
    sl.rel = "stylesheet", sl.dataset.cap = "1", sl.href = il.cssUrl, d.appendChild(sl);
  }
  const Dl = document.createElement("div");
  Dl.className = "settings-mount", d.appendChild(Dl);
  const Rl = Fy.createRoot(Dl);
  Rl.render(p.createElement(ao));
  const gl = { root: Rl, shadowRoot: d };
  return Ev.set(_, gl), { shadowRoot: d };
}
export {
  uo as mountSettings
};
