-- AddForeignKey
ALTER TABLE "StopRequest" ADD CONSTRAINT "StopRequest_tutorId_fkey" FOREIGN KEY ("tutorId") REFERENCES "TutorProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE;

