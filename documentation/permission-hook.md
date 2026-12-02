# Answer prompts from the dashboard

An optional global Claude Code hook sends each permission prompt of your normal sessions (terminal and desktop app) to this server. The session's detail card then shows **Allow** / **Deny**, with an optional message for a denial.

The terminal still shows its own dialog at the same time. **The first answer wins.**

## Install and remove

```sh
node server.js --install-hook
```

This merges two entries into `~/.claude/settings.json`: the permission hook and the AskUserQuestion hook (see below). Other keys and hooks stay; running it again replaces only these entries. Options:

- `--port <n>`: the port in the hook's URL (default 4545). It must match the port the server runs on.
- `--settings <file>`: change another settings file.
- `--no-ask`: leave out the AskUserQuestion hook.

The entries it adds:

```json
{"hooks":{
  "PermissionRequest":[{"hooks":[{"type":"http","url":"http://127.0.0.1:4545/hook/permission","timeout":300}]}],
  "PreToolUse":[{"matcher":"AskUserQuestion","hooks":[{"type":"http","url":"http://127.0.0.1:4545/hook/pretool","timeout":86400}]}]
}}
```

If you installed the hook before version 0.1.4, run `--install-hook` again to add the AskUserQuestion entry.

To remove it:

```sh
node server.js --uninstall-hook
```

This removes only entries whose URL is `http://127.0.0.1:<port>/hook/permission` or `/hook/pretool`, and cleans up an empty `hooks` key. You can also delete the `PermissionRequest` entry with that URL by hand.

Hooks apply to Claude Code sessions started after the settings change; running sessions usually pick it up too.

## If the dashboard is not running

The hook fails open: when the server is down, the hook call is a non-blocking error and the terminal works as before. Never set `onFailure: "block"` on this entry.

While the dashboard is up, nothing changes in the terminal either. The hook only adds a second place to answer.

## What happens to a prompt

1. Claude Code posts the prompt to `/hook/permission`. The server keeps the tool name and a 200-character summary (command, file path, pattern or URL), never file content and never the full input.
2. The session turns blue (approval) on the page, and its card shows Allow / Deny.
3. Your answer goes back to Claude Code as the hook's decision.

The server lets the terminal decide (an empty answer) when:

- the session file goes from waiting to something else, because you answered in the terminal;
- the process is gone;
- the transcript gets new lines after the prompt (with 1.5 seconds of grace);
- the hook connection closes;
- 280 seconds pass (the hook's timeout is 300).

Anything doubtful ends this way, so the worst case is answering in the terminal as before.

## Not handled by the hook

- Sessions started or continued from the dashboard: they are answered in their own chat panel, so the hook answers empty at once.
- AskUserQuestion on the permission hook.
- Requests that are not valid JSON.
- More than 8 prompts per session, or 20 in total.

`node server.js --no-hook` turns all of this off: every hook call gets an empty answer at once.

## AskUserQuestion (choices forms)

When Claude asks you a question with choices in a terminal or desktop session, the dashboard shows it as the same form you get in a dashboard chat: options, "Other" with your own text, and **Send answer** / **Skip**.

A PreToolUse hook runs before the tool, so the terminal shows its own question only after the hook returns. That is why the server takes a question **only while a dashboard page is open** (the browser page or the desktop app, on any view).

- No dashboard open: the hook answers empty at once and the terminal asks as usual. Nothing waits.
- A dashboard is open: the blue **Question for you** alert shows. Click it to open that session's panel with the form. The panel does not need to be open when Claude asks.
- The question then waits in the dashboard for the **Question hold (seconds)** setting (Settings dialog, General; default 60, 0 to 3600). Answer or skip it there inside that time and the terminal never shows it. Closing the panel or the page does not send it back early. The setting is saved on this computer and read for every new question, so a change needs no restart.
- When the time runs out unanswered, the server lets the hook go and the terminal shows the form. The card in the dashboard stays as a read-only mirror ("Answer in the terminal"; there are no answer buttons, and the answer endpoint returns 409). It clears when the session moves on (you answered in the terminal, or the transcript grew), when you press Esc, or when the Claude process ends.
- Set it to 0 and the terminal asks at once; the dashboard only mirrors it.
- The question hook's timeout is 86400 seconds (24 hours). Claude Code enforces this timeout, so `--install-hook` writes it. A hook installed before 0.1.7 has 300 seconds: run `node server.js --install-hook` again and restart the session, or the question goes back to the terminal after 5 minutes.

The server has this on by default. `node server.js --no-ask-hook` (or `AICO_DASH_ASK=0`) turns it off: every question is then answered in the terminal only.

## Known limits

First answer wins is tested with scripts, answering in the dashboard first. That the terminal dialog closes when the dashboard answers first, and that the hook is released when you answer in the terminal, are handled by the rules above but not yet tested by hand in the interactive terminal.

## Security

The hook endpoint has no secret: http hooks can only send headers from environment variables the Claude process has, and the desktop app does not share your shell's environment. The endpoint accepts loopback calls only, with the same Host and Origin checks as the rest of the server, and JSON only.

A caller can at most show a card. Answering it still needs the page token. Any local program could show a fake card; that is the same trust level as the rest of this local-only server.
