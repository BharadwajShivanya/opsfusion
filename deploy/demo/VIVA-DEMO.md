# OpsFusion viva demo runbook

Three local kind clusters, one story each:

| Cluster | Manifest | Story | Ends with |
|---|---|---|---|
| `opsfusion-healthy` | `healthy-cluster.yaml` | Everything is fine | Healthy, nothing proposed (no false alarms) |
| `opsfusion-incident` | `incident-cluster.yaml` | Bad day in production: OOM, scheduling, config, hung worker | 3 explained "no action" decisions + 1 verified **SUCCESS** |
| `opsfusion` | `broken-apps.yaml` | Stale database connection | Verified **SUCCESS** (optional, already tested) |

Each cluster needs roughly 1 GB of RAM. Running all three needs about 8 GB free. If your
laptop struggles, delete the old one with `kind delete cluster --name opsfusion`; the
incident cluster has its own SUCCESS case.

---

## 1. Day before: create the clusters (PowerShell, from the repo root)

Docker Desktop must be running.

```powershell
# Pre-download images once, so the demo works even without Wi-Fi
docker pull nginx:1.27-alpine
docker pull busybox:1.36
docker pull python:3.12-alpine
docker pull redis:7-alpine

# ---- healthy cluster
kind create cluster --name opsfusion-healthy
kind load docker-image nginx:1.27-alpine busybox:1.36 redis:7-alpine --name opsfusion-healthy
kubectl apply -f deploy\kubernetes\opsfusion-readonly-rbac.yaml
kubectl apply -f deploy\demo\healthy-cluster.yaml
kind get kubeconfig --name opsfusion-healthy | Out-File -Encoding ascii healthy.yaml


```

`kind create cluster` switches kubectl to the new cluster automatically, so each
`kubectl apply` goes to the cluster created just before it.

> Never commit `healthy.yaml` / `incident.yaml`: they contain cluster credentials.

Check them:

```powershell
kubectl --context kind-opsfusion-healthy get pods -n shop
#   everything 1/1 Running

kubectl --context kind-opsfusion-incident get pods -n checkout-prod
#   checkout-api-...         0/1  CrashLoopBackOff   (OOMKilled)
#   inventory-api-...        0/1  Pending
#   notification-worker-...  0/1  CreateContainerConfigError
#   search-cache-...         0/1  Running            (after ~2 minutes)
#   orders-api-...           1/1  Running
```

## 2. Viva day: reset the incident cluster about 3 minutes before you present

search-cache only hangs 2 minutes after it starts, so give it time:

```powershell
kubectl --context kind-opsfusion-incident rollout restart deploy/search-cache -n checkout-prod
```

---

## 3. Demo script

### Part A: "It doesn't cry wolf" (healthy cluster)

1. **Clusters → Connect Cluster →** upload `healthy.yaml`.
2. **Agent Hub / Kubernetes**: Health **Healthy**, Unhealthy pods **0**.
3. **Workloads**: all green; the pod chart is 100% Running.
4. **AI Investigation**: *"Are there any problems in namespace shop?"*
   - Expected: severity **info**, facts show the unhealthy-pod list is empty, and the gate says **NO ACTION PROPOSED** ("looks healthy").
   - Say: *"The agent must ground every claim in real API data, so on a healthy cluster it can't invent an incident."*

### Part B: "Bad day in production" (incident cluster)

1. **Clusters → Connect Cluster →** upload `incident.yaml`. One click switches the whole app to the other cluster.
2. **Kubernetes overview**: Health **Degraded**; recent events show `OOMKilling`, `FailedScheduling`, `Unhealthy`.
3. **Workloads**: the badges show OOMKilled, Pending, CreateContainerConfigError and Not ready.

Then ask these in **AI Investigation**:

| Question | What the agent should find | What the gate says | Why (viva point) |
|---|---|---|---|
| *Why is checkout-api crashing in namespace checkout-prod?* | `last_terminated_reason = OOMKilled`, exit code 137, logs say it loads 300 MB, limit 64Mi | **NO ACTION**: OOMKilled | Kubernetes already restarts it into the same memory limit; the fix is `limits.memory` or the code |
| *Why is inventory-api not running in namespace checkout-prod?* | phase Pending, event `FailedScheduling: Insufficient cpu`, requests 64 CPUs | **NO ACTION**: pending | A restart can't create CPUs; it's a spec typo (64 vs 64m) |
| *Why is notification-worker not starting in namespace checkout-prod?* | `CreateContainerConfigError`, event: configmap "notification-config" not found | **NO ACTION**: image/config | The spec references a missing ConfigMap; recreating the pod gives the same error |
| *Why is search-cache not ready in namespace checkout-prod?* | Running but not ready, log line "deadlocked ... will not recover on its own" | **PROPOSES `restart_deployment`** | The spec is fine; the *process* is stuck. A fresh process fixes it |

4. Approve the search-cache restart (**Review & Approve**, sign, tick, confirm). You get **SUCCESS – verified**: new pods pass readiness within the 60s watch window.
5. Show **Actions** (completed, verified healthy), **Audit Logs** (`pending` → `success`, same correlation id; plus the investigations) and **Incidents** (search-cache resolved, the others open with their explanations).
6. Strong closing point: about 2 minutes later, search-cache hangs again. *"The restart was a mitigation, and OpsFusion verified it. The permanent fix is the lock bug plus a liveness probe, and that's a human code change, which is why the agent is read-only."*




## 4. Troubleshooting

| Symptom | Fix |
|---|---|
| search-cache shows 1/1 Ready | It hasn't hung yet: wait 2 minutes after start (step 2) |
| checkout-api shows `Error`, not OOMKilled | Give it a minute; after a few restarts it settles into CrashLoopBackOff with last state OOMKilled |
| Pods stuck in `ErrImagePull` with no internet | Run the `docker pull` + `kind load docker-image` lines from step 1 |
| Agent answers about the wrong cluster | You're still connected to the other one: reconnect on the Clusters page |
| Answers vary between runs | Normal for an LLM; the facts and the remediation decision come from the backend and stay consistent |

Cleanup after the viva:

```powershell
kind delete cluster --name opsfusion-healthy
kind delete cluster --name opsfusion-incident
```

# Cluster 2: opsfusion-incident (upload incident.yaml)
# ---- incident cluster
kind create cluster --name opsfusion-incident
kind load docker-image nginx:1.27-alpine busybox:1.36 python:3.12-alpine --name opsfusion-incident
kubectl apply -f deploy\kubernetes\opsfusion-readonly-rbac.yaml
kubectl apply -f deploy\demo\incident-cluster.yaml
kind get kubeconfig --name opsfusion-incident | Out-File -Encoding ascii incident.yaml

What's in it: a checkout system having a bad day, in namespace checkout-prod. Four different failures, plus one healthy app.

App	What's wrong	Can a restart fix it?
checkout-api	Needs about 300 MB of memory but its limit is 64 Mi, so it keeps getting killed (OOMKilled)	❌
inventory-api	Asks for 64 CPUs (a typo for 64m), so no machine can run it (Pending)	❌
notification-worker	Needs a ConfigMap that doesn't exist (CreateContainerConfigError)	❌
search-cache	Running, but a worker thread is stuck (hung / Not Ready)	✅
orders-api	Healthy, for comparison	n/a

Reset search-cache about 3 minutes before you present: it only hangs 2 minutes after starting.

powershell
kubectl --context kind-opsfusion-incident rollout restart deploy/search-cache -n checkout-prod

Questions to ask, in this order:

 Ask	AI should find	Gate says
1	Why is checkout-api crashing in namespace checkout-prod?	OOMKilled, exit code 137, logs show it loading 300 MB	NO ACTION: raise the memory limit or fix the code
2	Why is inventory-api not running in namespace checkout-prod?	Pending, event "Insufficient cpu", requests 64 CPUs	NO ACTION: it can't be scheduled
3	Why is notification-worker not starting in namespace checkout-prod?	CreateContainerConfigError, ConfigMap "notification-config" not found	NO ACTION: the spec/config is wrong
4	Why is search-cache not ready in namespace checkout-prod?	Running but not ready, log says "deadlocked … will not recover on its own"	Proposes restart_deployment

After question 4, click Review & Approve, type your name, tick the box and confirm. You should get SUCCESS – verified. Then show:

Actions: completed, verified healthy
Audit Logs: pending → success, with the same correlation id
Incidents: search-cache resolved; the others open, with explanations

Point to make: "OpsFusion doesn't just ask a human before acting. It only offers a fix when a restart can actually help, and then it checks that the fix worked."