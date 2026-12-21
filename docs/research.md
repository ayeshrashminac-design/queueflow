# Research methodology

Choose any scenario in Research Lab and run the default 10 consecutive seeds with 60 arrivals per seed. The defaults use a rolling window of ten valid observations and a minimum sample of three. The caller can change the starting seed, repetition count, arrivals, scheduling and duration distributions, simulated history, grace period, and the proportions of missed turns, returns, and cancellation attempts.

The discrete-event simulation records issue, call, check-in, finish, pause, resume, miss, rejoin, and cancellation events. Rejoins enter behind at most two waiting customers. The worker computes the full log before playback. Playback speed and pause controls change presentation only. Both estimators calculate against the same history and counter state.

- **Rolling mean** uses the arithmetic mean of the rolling service durations.
- **Rolling minimum** uses the minimum of those same observations.
- Both add the nonnegative residual service delay plus the number ahead multiplied by the corresponding service-time estimate.
- The initial wait is the first call timestamp minus issue timestamp. Rejoin wait starts at re-entry. Revised estimates use the time from the revision to that episode’s call.
- Errors are estimated minus actual seconds. MAE averages the absolute errors on matched observations. Underestimation is the percentage of scored observations with a negative error. Coverage divides scored observations by eligible observations with an eventual call. The report also counts missing estimates, cancellations, uncalled arrivals, and signed bias.

Save runs by executing them. Export JSON for the full configuration, seeds, events, observations, and metrics, or export CSV for the matched and unavailable observations. Research data lives in browser-local IndexedDB and can be exported for backup and analysis. The measured comparison concerns prediction accuracy. Both methods use the same actual service order and wait durations.

## Usability evaluation

Record each participant’s identifier, test date, each task outcome, all ten SUS responses and optional feedback. Use participant codes in place of names. Evaluate realistic tasks from the Expo walkthrough. Record one session per participant. Use the standard alternating SUS scoring rule. For odd items subtract one from each rating. For even items subtract each rating from five. Multiply the sum by 2.5.

The built-in prompts preserve the item polarity and intent in plain language. For a formal instrument comparison, administer the original SUS questionnaire, then enter its ten answers in order. The targets are at least ten participants, at least 80% completed task attempts, and mean SUS of at least 70/100. All displayed totals come from completed sessions. The initial result is “Evaluation pending.” [System Usability Scale reference](https://hriscaledatabase.psychology.gmu.edu/usability/2025/01/13/SUS.html)

