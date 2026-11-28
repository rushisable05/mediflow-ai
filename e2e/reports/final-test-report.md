# Suite G: Final Playwright 3-Execution Test Report

| Test Name | Exec 1 | Exec 2 | Exec 3 | Passed | Failed | Flaky | Error Details |
|---|---|---|---|---|---|---|---|
| valid doctor login, protected route access, and logout | passed | passed | passed | 3 | 0 | NO | - |
| rejects invalid password and invalid User ID | passed | passed | passed | 3 | 0 | NO | - |
| valid receptionist login and logout | passed | passed | passed | 3 | 0 | NO | - |
| invalid receptionist credentials show error | passed | passed | passed | 3 | 0 | NO | - |
| patient books an appointment without login and receives booking reference | passed | passed | passed | 3 | 0 | NO | - |
| prevents double booking on simultaneous requests for the same slot | passed | passed | passed | 3 | 0 | NO | - |
| rejects past dates | passed | passed | passed | 3 | 0 | NO | - |
| unauthenticated visitor cannot access protected admin APIs | passed | passed | passed | 3 | 0 | NO | - |
| unauthenticated visitor is redirected from admin dashboards | passed | passed | passed | 3 | 0 | NO | - |
| SendGrid inbound webhook accepts email and prevents duplicates | passed | passed | passed | 3 | 0 | NO | - |
| Sentry controlled test endpoint reports error in non-production | passed | passed | passed | 3 | 0 | NO | - |