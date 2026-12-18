ALTER TABLE "User" ADD CONSTRAINT "User_authVersion_check" CHECK ("authVersion" > 0);
ALTER TABLE "Session" ADD CONSTRAINT "Session_authVersion_check" CHECK ("authVersion" > 0);
ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_purpose_check" CHECK ("purpose" IN ('password-reset','order-access'));
ALTER TABLE "AccountToken" ADD CONSTRAINT "AccountToken_expiry_check" CHECK ("expiresAt" > "createdAt");
ALTER TABLE "OrderChallenge" ADD CONSTRAINT "OrderChallenge_attempts_check" CHECK ("attempts" BETWEEN 0 AND 5);
ALTER TABLE "OrderChallenge" ADD CONSTRAINT "OrderChallenge_expiry_check" CHECK ("expiresAt" > "createdAt");
