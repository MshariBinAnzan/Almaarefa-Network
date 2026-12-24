# Almaarefa Network — Complete Graduation Project Documentation

## 📌 1. Project Idea, Problem & Solution
**Almaarefa Network** is a private, verified, and unified digital campus community platform designed specifically for **Almaarefa University** students.

* **The Problem:** Students currently rely on fragmented tools. General messaging and social apps (WhatsApp, Telegram, X, Instagram) lack student verification—allowing unauthorized users, ads, and spam into academic groups—while causing heavy distractions. Conversely, official Learning Management Systems (LMS) focus strictly on course delivery and grades, lacking peer-to-peer social collaboration, student club management, and campus life integration.
* **The Solution:** Almaarefa Network complements the existing LMS rather than replacing it. It centralizes **course discussions**, **student clubs**, and **campus events** into a single, secure, distraction-free environment restricted exclusively to verified Almaarefa University members.
* **Key Impact:** Improves academic focus, streamlines club outreach, strengthens institutional identity and belonging, and simplifies onboarding for new students from day one.

---

## 📊 2. Competitive Benchmark (Existing Solutions vs. Almaarefa Network)
| Platform | Type | Strengths | Limitations |
| :--- | :--- | :--- | :--- |
| **Moodle** | Open-Source LMS | Free, customizable, widely adopted | No social/club features, complex setup, instructor-driven |
| **Canvas** | Commercial LMS | Modern UI, strong analytics, LTI integrations | High cost, no extracurricular/club support |
| **Blackboard** | Commercial LMS | Comprehensive course tools, long track record | Very expensive, steep learning curve, dated UI |
| **WhatsApp / Telegram** | Messaging Apps | Fast, free, familiar | No student verification, spam-prone, no academic structure |
| **Facebook Groups** | Social Network | Large user base, event/post features | No student verification, heavy ads, declining youth adoption |
| **Almaarefa Network** | **University Platform** | **Verified login, unified academic + social spaces, clubs, events, moderation** | **New system requiring initial user adoption effort** |

---

## 👥 3. Stakeholders & Target Users
1. **Almaarefa University Students (Primary Users):** Join official course groups, engage in academic discussions, share study files, follow clubs, and track campus events.
2. **Student Clubs & Leaders:** Create official club pages, publish events/activities, manage club members, share materials, and collect student feedback.
3. **System Administrators:** Verify user accounts, control access, review user reports, remove inappropriate content, and maintain platform health.

---

## ✨ 4. Complete System Features & Functional Requirements

### A. Verified Identity & Account Management
* **University-Only Registration & Login:** Authentication via verified Almaarefa University credentials (e.g., university email), rejecting any non-verified or external accounts.
* **Personal Student Profiles:** Create and edit profiles featuring name, photo, major, and academic year.
* **Administrative Account Control:** Admins can suspend, reactivate, or permanently remove accounts.

### B. Course Communities & Academic Collaboration
* **Official Course Groups:** Dedicated discussion spaces linked to real university courses.
* **Rich Content Sharing:** Students can post questions, reply to threads, react to posts, and share academic files/materials.
* **In-Course Search:** Built-in search functionality within course communities to easily locate past discussions and study resources.

### C. Student Clubs & Campus Events
* **Official Club Pages:** Recognized clubs can establish dedicated pages to reach the verified student body.
* **Club Member Management & Feedback:** Tools for clubs to manage members, distribute materials, and gather student feedback.
* **Event Publishing:** Clubs can publish structured events with title, date, time, location, and description.
* **Unified Campus Event Calendar:** A centralized calendar aggregating all upcoming university and club events in one view.
* **Club Following:** Students can follow clubs to stay updated on activities.

### D. Communication & Smart Notification System
* **Real-Time Alerts:** Automated email and push notifications for thread replies, new club events, and important campus announcements.
* **Notification Customization:** Students can mute or customize notification preferences to prevent alert fatigue.

### E. Content Moderation, Trust & Ethics
* **One-Click Reporting:** Any user can flag/report spam, advertisements, bullying, or inappropriate content.
* **Admin Moderation Dashboard:** Tools for administrators to review flagged reports and delete irrelevant or harmful posts.
* **Accountability Audit Logs:** Automated logging of all moderation actions for transparency and governance.

---

## ⚙️ 5. Non-Functional Requirements (Quality Attributes)
* **Security & Privacy:** Encrypted `HTTPS` communication, hashed passwords (never stored in plain text), strict data minimization, user consent, and full compliance with Almaarefa University policies and Saudi data protection regulations (zero third-party data sharing).
* **Cross-Platform Usability:** Simple, accessible, mobile-first web interface optimized for smartphones, tablets, and desktop browsers (Chrome, Edge, Safari, Firefox).
* **Localization Readiness:** Built in English with UI architecture designed to easily support an Arabic version in the future.
* **Performance:** Main feed loads in $\le 5$ seconds under normal network conditions (campus Wi-Fi or mobile data), supporting concurrent usage by at least $50\%$ of the active student population.
* **Reliability & Availability:** Minimum $99\%$ uptime during the academic semester, backed by automated data backups to prevent data loss.
* **Modular Scalability & Future Projection:** Service-oriented, modular architecture allowing seamless future expansion—such as personalized AI recommendations and direct instructor participation—without a full system redesign.

---

## 🏗️ 6. High-Level System Architecture & External Interactions
* **External Systems:**
  1. *University Authentication System:* Verifies student identity.
  2. *University Academic Portal (Read-Only):* Supplies official course data to link course groups accurately.
  3. *Notification Service:* Handles email and push alerts.
* **System Inputs:** Student credentials & profile data, posts/comments/files, club event details, user reports, and admin moderation actions.
* **System Outputs:** Verified user profiles, organized course feeds, club hubs, unified event calendar, targeted notifications, and moderation logs.

---

## 📋 7. Assumptions & Constraints
* **Assumptions:** Almaarefa University provides a student identity verification mechanism (such as university email); students have internet-enabled devices; recognized clubs adopt the platform as an official channel; admins actively monitor reports.
* **Constraints:** Access is strictly closed to Almaarefa University (no public or external university registration); must comply with Saudi privacy laws; scope and tech stack are tailored to graduation project timelines, team size, and Computer Science curriculum technologies.