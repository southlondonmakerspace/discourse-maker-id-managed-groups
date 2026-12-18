import { ajax } from "discourse/lib/ajax";
import { apiInitializer } from "discourse/lib/api";

const ICON =
  '<svg class="maker-id-managed__icon" viewBox="0 0 512 512" width="1em" height="1em" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M256 80c-47 0-90 19-121 50l-23-23c-5-5-14-1-14 6v85c0 5 4 9 9 9h85c7 0 11-9 6-14l-30-30c21-21 49-33 88-33 56 0 104 36 121 87l47-13C417 132 342 80 256 80zm146 217c-21 21-49 33-88 33-56 0-104-36-121-87l-47 13c20 70 95 122 168 122 47 0 90-19 121-50l23 23c5 5 14 1 14-6v-85c0-5-4-9-9-9h-85c-7 0-11 9-6 14l30 30z"/></svg>';

const VERSION = "1.7.0";
const CACHE_KEY = "maker-id-managed-groups";
const CACHE_MS = 2 * 60 * 1000;

// Controls hidden behind the alert on a managed group's page.
const CONTROLS =
  ".group-members-manage, .group-member-dropdown, .group-details-button .btn-danger, form.groups-form";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export default apiInitializer((api) => {
  // Source 1 (everyone): names from the discourse-scim plugin endpoint, which already
  // respects group visibility. Source 2 (admins only, when the endpoint is missing):
  // work it out from Discourse's own associated group data, slowly, because Discourse
  // rate limits one request per group.
  document.body.dataset.makerIdManaged = VERSION;

  let names = new Set();
  const checked = new Set();
  let endpointMissing = false;
  let lastFetch = 0;
  let verifiedPath = null;
  let scanning = false;
  let unlocked = false;

  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || "null");
    if (cached && Date.now() - cached.at < CACHE_MS) {
      names = new Set(cached.names);
      cached.checked.forEach((n) => checked.add(n));
    }
  } catch {
    // Storage unavailable: start empty.
  }

  const save = () => {
    try {
      sessionStorage.setItem(
        CACHE_KEY,
        JSON.stringify({
          at: Date.now(),
          names: [...names],
          checked: [...checked],
        })
      );
    } catch {
      // Ignore.
    }
  };

  const refresh = async () => {
    if (endpointMissing || Date.now() - lastFetch < 15000) {
      return;
    }
    lastFetch = Date.now();
    try {
      const result = await ajax("/scim-managed-groups.json");
      names = new Set((result.groups || []).map((n) => n.toLowerCase()));
      decorate();
    } catch {
      endpointMissing = true;
      decorate();
    }
  };

  const currentGroupName = () => {
    const match = window.location.pathname.match(/^\/g\/([^/]+)/);
    return match ? decodeURIComponent(match[1]) : null;
  };

  const adminScan = async () => {
    const user = api.getCurrentUser();
    if (!endpointMissing || !user?.admin || scanning) {
      return;
    }

    const wanted = new Set(
      [...document.querySelectorAll(".group-box[data-group-name]")].map(
        (box) => box.dataset.groupName
      )
    );
    const current = currentGroupName();
    if (current) {
      wanted.add(current);
    }
    // A group's own page is always rechecked once per visit, so a group linked a moment
    // ago shows up. Others are rechecked when the cache expires.
    const recheckCurrent = current && verifiedPath !== window.location.pathname;
    const todo = [...wanted].filter(
      (n) => (recheckCurrent && n === current) || !checked.has(n.toLowerCase())
    );
    if (!todo.length) {
      return;
    }

    scanning = true;
    const startPath = window.location.pathname;
    try {
      // Fetched fresh every scan: a newly linked group has a new associated group id.
      const list = await ajax("/associated_groups.json");
      const scimIds = new Set(
        (list.associated_groups || [])
          .filter((g) => g.provider_name === "scim")
          .map((g) => g.id)
      );

      for (const name of todo) {
        if (window.location.pathname !== startPath) {
          break; // Left the page: unchecked groups are picked up next visit.
        }

        for (let attempt = 0; attempt < 5; attempt++) {
          try {
            const detail = await ajax(`/g/${encodeURIComponent(name)}.json`);
            const linked = detail.group?.associated_group_ids || [];
            if (linked.some((id) => scimIds.has(id))) {
              names.add(name.toLowerCase());
            } else {
              names.delete(name.toLowerCase());
            }
            checked.add(name.toLowerCase());
            break;
          } catch (e) {
            // Rate limited: wait it out and try the same group again.
            await sleep(e?.jqXHR?.status === 429 ? 5000 : 500);
            if (attempt === 4) {
              checked.add(name.toLowerCase());
            }
          }
        }

        save();
        decorate();
        await sleep(400);
      }
    } catch {
      // No admin data available: show nothing.
      verifiedPath = startPath;
    } finally {
      scanning = false;
    }

    // Cards loaded while this scan ran (infinite scroll) still need checking.
    decorate();
  };

  const makeBadge = (extraClass) => {
    const badge = document.createElement("span");
    badge.className = `maker-id-managed ${extraClass}`;
    badge.title = settings.tooltip_text;
    badge.innerHTML = ICON;
    const label = document.createElement("span");
    label.className = "maker-id-managed__label";
    label.textContent = settings.label_text;
    badge.appendChild(label);
    return badge;
  };

  const syncBadge = (holder, selector, extraClass, isManaged, place) => {
    const existing = holder.querySelector(selector);
    if (isManaged && !existing) {
      place(makeBadge(extraClass));
    } else if (!isManaged && existing) {
      existing.remove();
    }
  };

  // On the Members tab the alert sits just above the filter box and stays hidden until
  // that box exists, so it never flashes under the header first. On other tabs it sits
  // under the group header. Returns false when there is nowhere to put it yet.
  const placeAlert = (alert) => {
    const onMembersTab = /^\/g\/[^/]+(\/members)?\/?$/.test(
      window.location.pathname
    );

    if (onMembersTab) {
      const actions = document.querySelector(".group-members-actions");
      if (!actions) {
        return false;
      }
      if (alert.nextElementSibling !== actions) {
        actions.insertAdjacentElement("beforebegin", alert);
      }
      return true;
    }

    const info = document.querySelector(".group-info");
    if (!info) {
      return false;
    }
    if (alert.previousElementSibling !== info) {
      info.insertAdjacentElement("afterend", alert);
    }
    return true;
  };

  const syncAlert = (isManagedPage) => {
    const hasControls = !!document.querySelector(CONTROLS);
    const show = settings.lock_controls && isManagedPage && hasControls;
    const lock = show && !unlocked;

    document.body.classList.toggle("maker-id-locked", lock);
    const dimForm = lock && /\/manage\/membership/.test(window.location.pathname);
    document.body.classList.toggle("maker-id-locked-membership", dimForm);
    document.querySelectorAll(".user-content form.groups-form").forEach((form) => {
      form.inert = dimForm;
    });

    let alert = document.querySelector(".maker-id-alert");
    if (!show) {
      alert?.remove();
      return;
    }

    if (!alert) {
      alert = document.createElement("div");
      alert.className = "maker-id-alert";
      alert.setAttribute("role", "status");
      alert.innerHTML = ICON;

      const text = document.createElement("div");
      text.className = "maker-id-alert__text";
      const title = document.createElement("strong");
      title.textContent = settings.alert_title;
      const body = document.createElement("span");
      body.textContent = settings.alert_text;
      text.append(title, body);

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-default maker-id-alert__toggle";
      button.addEventListener("click", () => {
        unlocked = !unlocked;
        decorate();
      });

      alert.append(text, button);
    }

    if (!placeAlert(alert)) {
      alert.remove();
      return;
    }

    alert.querySelector(".maker-id-alert__toggle").textContent = unlocked
      ? settings.lock_button_text
      : settings.unlock_button_text;
  };

  function decorate() {
    adminScan();

    // Groups index: pill on the bottom row, opposite the Closed / Member / Join label.
    document.querySelectorAll(".group-box[data-group-name]").forEach((box) => {
      const holder = box.querySelector(".group-membership");
      if (!holder) {
        return;
      }
      syncBadge(
        holder,
        ":scope > .maker-id-managed--card",
        "maker-id-managed--card",
        names.has(box.dataset.groupName.toLowerCase()),
        (badge) => holder.append(badge)
      );
    });

    // Group page: the alert hiding manual controls.
    const current = currentGroupName();
    const isGroupPage = !!current && !document.querySelector(".group-box");
    const isManagedPage = isGroupPage && names.has(current.toLowerCase());

    syncAlert(isManagedPage);
  }

  let queued = false;
  const schedule = () => {
    if (queued) {
      return;
    }
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      decorate();
    });
  };

  api.onPageChange(() => {
    unlocked = false; // Controls are hidden again on every page view.
    refresh();
    schedule();
  });
  refresh();

  new MutationObserver(schedule).observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["data-group-name"],
  });
});
