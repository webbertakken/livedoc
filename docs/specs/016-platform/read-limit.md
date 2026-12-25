# Read limit

Everything docs.nu knows lies in one database, which answers one query at a time.
What one read takes, everybody waits for.
So what one network may read in a minute has a limit, counted in the database's own time.

## Vocabulary

- **Network**: where a request comes from, `clientNetwork`: an IPv4 `/24`, an IPv6 `/56`.
- **Unit**: what a read is counted in.
- **Held back**: what a network is once its units for the minute are gone, until the minute ends.

## What a read costs

- Every read takes one unit, before the database is asked anything.
- It takes one more for every `UNIT_MS` (4 ms, default) that the database worked for it, by D1's own measure.
- One read takes at most `TIME_UNITS_MAX` (50, default) units for its time.
- What a route last took for a network is taken before its next read runs.
  So reads that are sent all at once are held by what they cost as well.
- A slow read that nobody has written yet is therefore held without anybody adding a limit to it.

## Three counts

| Count     | What it holds                                                   | Units a minute  |
| --------- | --------------------------------------------------------------- | --------------- |
| `page`    | every read that is not one of the two below, sign-in checks too | 2,000 (default) |
| `token`   | a read with an API token or a workbench session                 | 2,000 (default) |
| `picture` | a stored file as it lies: an image, a file, a thumbnail, a font | 6,000 (default) |

- A guest, a person signed in and somebody with neither count together: the network is what costs something.
- A picture that is drawn for the asker, such as a render or a share card, counts as a `page`.
- Our own workers name no address: each token they bring has its own limit
  ([Public api and tokens](../015-api/public-api-and-tokens.md) §3.5), and what they read without one counts together.
- The limits a route has of its own come on top.

## Where the numbers come from

- Opening the Explorer asks 14 reads, a new document 3, and thumbnails count as pictures.
- A room holds 100 people, who can all open one document from one address in one minute.
- The busiest minute of one address in a week of docs.nu was 165 reads.
- 2,000 units are at most 8 seconds of the database's time, so one network leaves it to everybody else.

## Refusals

- A network held back is answered `429` `rate_limited` with `Retry-After`, and the database is not asked.
- A limiter that fails holds nobody back and logs `[read-limit] count_failed`.
- A host without the limiters holds nobody back, so a self-host needs none.
- Cloudflare counts each of its locations by itself, so a network that reaches several has the limit in each.

## Webber hears of it

By email to the owner of the Bug Tracker, as worker issues go ([Worker issues](worker-issues.md) "The email"):

- when the database refused a request for being overloaded;
- when a network was held back for ten minutes on end (default), a pause of two minutes ending it (default).

Each is told once a day at most (default), however many requests ran into it.
The worker issues ledger remembers, since the database may be what is in trouble.
The email names the network, so it can be blocked; LiveDoc stores it nowhere.
