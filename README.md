# Maker ID Managed Groups

A Discourse theme component that marks groups whose membership is synced from Maker ID (SCIM). On the groups page each managed group card gets a sync icon pill, "Managed by Maker ID", on its bottom row, opposite the Closed, Member or Join label, which is left as it is.

## How it finds managed groups

1. **Everyone:** it reads `GET /scim-managed-groups.json`, added to the discourse-scim plugin in southlondonmakerspace/discourse-scim#5. The list only contains groups the viewer can already see.
2. **Admins, fallback:** if that endpoint is missing, it checks each group's `associated_group_ids` against the SCIM entries in `/associated_groups.json`. Discourse rate limits one request per group, so this runs slowly (one group every 0.4 seconds, waiting out any 429), caches results for two minutes in sessionStorage and always rechecks a group when you open its own page, and members see no badge until the plugin endpoint is deployed.

## Hiding manual controls

On a managed group's page, admins and owners see an alert ("Membership is managed by Maker ID") and these controls are hidden until they click "Edit anyway": Add Users, Invite, the member menu, bulk select, Delete, and the membership settings form (greyed out, not hidden). The controls are hidden again on every page view. Turn this off with `lock_controls`.

## Settings

* `label_text`: badge text, default "Managed by Maker ID".
* `tooltip_text`: hover text.
* `lock_controls`, `alert_title`, `alert_text`, `unlock_button_text`, `lock_button_text`: the alert and its buttons.

## Install

Admin, Customize, Themes, Install, From a git repository, then add the component to your theme.
