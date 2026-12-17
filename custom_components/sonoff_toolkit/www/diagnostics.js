// On-demand administrator trace reader. Never render the trace payload, variables or templates.
import { stamp, el, button, muted } from "./management-ui.js";

function verdict(trace, t) {
  if (trace.error || trace.script_execution === "error")
    return t("执行出错", "Execution error");
  if (trace.not_triggered || trace.script_execution === "failed_conditions")
    return t("条件未满足", "Conditions not met");
  if (trace.state === "running") return t("执行中", "Running");
  if (trace.script_execution === "finished") return t("流程已结束", "Finished");
  return trace.script_execution || trace.state || "—";
}
function timeline(h, trace, t) {
  const box = el("div", "trace-list");
  const steps = Object.entries(trace.trace || {})
    .flatMap(([path, entries]) => entries.map((x) => ({ ...x, path })))
    .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const heading = el("strong", "", verdict(trace, t));
  box.append(heading);
  for (const step of steps.slice(-60)) {
    const { path, result, timestamp } = step;
    const kind = path.split("/").at(-2);
    const name =
      kind === "trigger"
        ? t("触发", "Trigger")
        : kind === "condition" || kind === "conditions"
          ? t("条件", "Condition")
          : t("动作", "Action");
    const row = el(
      "div",
      "trace-step",
      el("time", "", stamp(timestamp, t)),
      el("span", "", name + " · " + path),
    );
    const data = step.changed_variables?.trigger?.event?.data;
    if (
      kind === "trigger" &&
      data &&
      /^(toggle|on|off|single|double|triple|hold)$/.test(data.command)
    )
      row.append(
        muted(
          "ZHA · " + (Number(data.endpoint_id) || "—") + " · " + data.command,
        ),
      );
    if (typeof result?.result === "boolean")
      row.append(
        muted(result.result ? t("满足", "Passed") : t("未满足", "Not met")),
      );
    const params = result?.params;
    if (params?.domain && params.service) {
      row.append(muted(params.domain + "." + params.service));
      for (const id of [
        params.target?.entity_id ?? params.service_data?.entity_id,
      ]
        .flat()
        .filter(Boolean)
        .slice(0, 8)) {
        const state = h.states[id]?.state;
        row.append(
          muted(
            String(id) +
              " · " +
              t("当前", "Now") +
              " " +
              (state === "unavailable"
                ? t("不可用", "Unavailable")
                : state || "—"),
          ),
        );
      }
    }
    if (step.error || step.template_errors)
      row.append(
        el(
          "b",
          "",
          t("此步出错，请查看 HA 轨迹", "Error here. See the HA trace."),
        ),
      );
    box.append(row);
  }
  if (!steps.length)
    box.append(muted(t("没有记录到执行步骤。", "No steps recorded.")));
  box.append(
    muted(
      t(
        "只显示最近 60 步。当前状态不能证明动作发生时的设备状态。",
        "Last 60 steps. Current state is not a historical device acknowledgement.",
      ),
    ),
  );
  return box;
}
/** Attach a lazy trace picker to a related automation. Ignore late responses after switching tools. */
export function diagnosis(host, run, state) {
  const t = (a, b) => host.t(a, b),
    item_id = state.attributes.id,
    domain = "automation";
  const box = el("div", "trace-box"),
    result = el("div");
  let sequence = 0;
  const valid = (n) => host.valid(run) && box.isConnected && n === sequence;
  const load = async (n, task) => {
    try {
      await task();
    } catch {
      if (valid(n))
        result.replaceChildren(
          muted(
            t(
              "轨迹已过期或无法读取，请刷新后重试。",
              "Trace expired or inaccessible. Refresh and retry.",
            ),
          ),
        );
    }
  };
  const toggle = button(
    t("查看执行轨迹", "Execution traces"),
    () => {
      const n = ++sequence;
      if (result.childElementCount) {
        result.replaceChildren();
        return;
      }
      result.replaceChildren(muted(t("正在读取…", "Loading…")));
      load(n, async () => {
        const response = await host.h.callWS({
          type: "trace/list",
          domain,
          item_id,
        });
        if (!valid(n)) return;
        const list = response
          .filter(
            (x) => x.item_id === item_id && x.domain === domain && x.run_id,
          )
          .sort(
            (a, b) =>
              Date.parse(b.timestamp.start) - Date.parse(a.timestamp.start),
          )
          .slice(0, 5);
        if (!list.length) {
          result.replaceChildren(
            muted(
              t(
                "暂无已保存轨迹，检查自动化是否启用及是否收到触发。",
                "No stored traces. Check the automation and its trigger.",
              ),
            ),
          );
          return;
        }
        const pick = el("select"),
          detail = el("div");
        pick.setAttribute("aria-label", t("执行时间", "Run time"));
        list.forEach((x) =>
          pick.add(
            new Option(
              stamp(x.timestamp.start, t) + " · " + verdict(x, t),
              x.run_id,
            ),
          ),
        );
        pick.onchange = () => {
          const index = ++sequence,
            run_id = pick.value;
          detail.replaceChildren(muted(t("读取步骤…", "Loading steps…")));
          load(index, async () => {
            const trace = await host.h.callWS({
              type: "trace/get",
              domain,
              item_id,
              run_id,
            });
            if (!valid(index)) return;
            if (
              trace.run_id !== run_id ||
              trace.item_id !== item_id ||
              trace.domain !== domain
            )
              throw Error();
            detail.replaceChildren(timeline(host.h, trace, t));
          });
        };
        result.replaceChildren(pick, detail);
        pick.onchange();
      });
    },
    "trace-toggle",
  );
  box.append(
    host.editLink(item_id, state.attributes.friendly_name || state.entity_id),
    toggle,
    result,
  );
  return box;
}
