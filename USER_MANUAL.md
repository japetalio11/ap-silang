# Silang User Manual
Version 0.0.1 · 4 December 2026 · Author: TODO: verify – documentation author

## Table of Contents
1. [Getting Started](#1-getting-started)
2. [Interface Anatomy](#2-interface-anatomy)
3. [Module Guide](#3-module-guide)
4. [Account & Profile Management](#4-account--profile-management)
5. [Data Synchronization & Backup](#5-data-synchronization--backup)
6. [Troubleshooting & FAQ](#6-troubleshooting--faq)
7. [Glossary](#7-glossary)
8. [Appendix A. Feature-to-Role Permission Matrix](#appendix-a-feature-to-role-permission-matrix)

## List of Figures
- [Figure 1. Staff workspace](#2-interface-anatomy)
- [Figure 2. Sign-in screen](#31-sign-in)
- [Figure 3. Dashboard](#32-dashboard)
- [Figure 4. Maternal records](#33-maternal-records)
- [Figure 5. Appointments](#34-appointments)
- [Figure 6. Referrals](#35-inter-clinic-referrals)
- [Figure 7. Messages](#36-messages)
- [Figure 8. Staff management](#37-staff-management)
- [Figure 9. Settings](#38-settings)
- [Figure 10. Superadmin workspace](#39-superadmin-workspace)
- [Figure 11. Admin staff list](#83-managing-staff-accounts)
- [Figure 12. Admin staff account actions](#84-changing-roles-passwords-and-account-status)
- [Figure 13. Staff availability](#85-setting-staff-availability)

## 1. Getting Started

### 1.1 Overview
Silang helps healthcare staff manage maternal records, appointments, referrals, messages, and staff accounts. A separate superadmin workspace manages facilities, users, and audit records.

### 1.2 Intended Users and Roles
| Role | Access shown in this repository |
|---|---|
| Nurse | Staff workspace; specific action permissions depend on assigned permissions. |
| Midwife | Staff workspace; specific action permissions depend on assigned permissions. |
| Admin | Staff workspace and staff account creation. |
| SystemAdmin | Administrative sign-in and management functions. |
| Mother | A separate mobile experience is referenced, but its screens are not present here. |
| Superadmin | Facility, user, and audit management workspace. |

> TODO: verify – exact mapping between SystemAdmin and superadmin roles, and all per-action permission defaults.

### 1.3 Prerequisites
Use a modern browser with an account supplied by your administrator. Internet access is needed for first sign-in and server-backed updates. The app offers installation from its browser interface.

> TODO: verify – supported browser and operating-system versions, production access URL, and mobile app installation source.

### 1.4 Installing / Accessing the System
1. Open the access link supplied by your administrator.
2. Sign in with your credentials.
3. To install the mothers' app, open **Install Silang Mobile for Mothers** in the sidebar.

### 1.5 Offline vs. Online Behavior
Previously saved sign-in data can unlock an offline workspace with a four-digit PIN. Some records and messages are stored on the device while offline. Open the online/offline control to inspect pending synchronization.

> **Warning:** Sign in again when prompted to sync saved offline records.

## 2. Interface Anatomy
**1. Sidebar.** Open **Dashboard**, **Maternal Records**, **Inter-Clinic Referrals**, **Appointments**, **Messages**, or **Staff Management**.
**2. Header.** Use the navigation and online/offline status controls.
**3. Settings.** Open account and workspace settings from the sidebar.
**4. Profile menu.** Open account actions.

![Figure 1. Staff workspace](docs/images/fig1-staff-workspace.png)
<!-- TODO: add screenshot of staff workspace with numbered callouts -->

## 3. Module Guide

### 3.1 Sign In
**Purpose:** Access your workspace.
**How to get there:** Open the app link.
**Prerequisites:** An account.

1. Enter your account details and select the sign-in action.
2. If offered, select **Sign in with Google**.
3. When offline, enter your saved four-digit PIN.

| Field | Required? | Description / validation rules |
|---|---|---|
| Password | Yes | Enter your account password. |
| Offline PIN | When offline | Four digits. |

> **Note:** **Forgot password?** appears on the form. Its destination needs verification.
> TODO: verify – exact behavior of the Forgot password? link.

![Figure 2. Sign-in screen](docs/images/fig2-sign-in.png)
<!-- TODO: add screenshot of sign-in screen -->

### 3.2 Dashboard
**Purpose:** View the main staff workspace.
**How to get there:** **Dashboard**.
**Prerequisites:** Sign in.

1. Select **Dashboard** in the sidebar.
2. Open a module using its sidebar label.

![Figure 3. Dashboard](docs/images/fig3-dashboard.png)
<!-- TODO: add screenshot of dashboard -->

### 3.3 Maternal Records
**Purpose:** Create and manage mother profiles, pregnancies, deliveries, prescriptions, and related records.
**How to get there:** **Maternal Records**.
**Prerequisites:** Sign in with appropriate permissions.

1. Select **Maternal Records**.
2. Select **Create Maternal Record** and complete the guided form.
3. Select **Save Changes**.
4. Use **Search mothers** or filters to find a record. Select **View All** to clear the view.
5. Open a mother profile to manage related information.
6. Select **Export CSV** to open export options.

| Field | Required? | Description / validation rules |
|---|---|---|
| Mother profile details | Varies | Complete fields marked as required in the guided form. |
| Clinical indicators | No, where marked optional | Enter available BMI and history details. |

> TODO: verify – complete registration field list and validation rules.

![Figure 4. Maternal records](docs/images/fig4-maternal-records.png)
<!-- TODO: add screenshot of maternal records and registration form -->

### 3.4 Appointments
**Purpose:** Schedule and review appointments.
**How to get there:** **Appointments**.
**Prerequisites:** A maternal record for mother-linked appointments.

1. Select **Appointments**.
2. Open the appointment creation form and enter the requested details.
3. To cancel an appointment, enter your password and select **Confirm Cancellation**.
4. Use **Delete Appointment** to remove an appointment when permitted.

> TODO: verify – exact creation button and form fields.

![Figure 5. Appointments](docs/images/fig5-appointments.png)
<!-- TODO: add screenshot of appointments calendar -->

### 3.5 Inter-Clinic Referrals
**Purpose:** Create and track referrals between clinics.
**How to get there:** **Inter-Clinic Referrals**.
**Prerequisites:** A maternal record.

1. Select **Inter-Clinic Referrals**.
2. Select **Create Referral** and complete the referral form.
3. Use **Search referrals...** and available filters to find a referral.
4. Select **Reset Filter** to clear filters.
5. Use **Export referrals** to download the list.

> TODO: verify – referral form fields and required recipient details.

![Figure 6. Referrals](docs/images/fig6-referrals.png)
<!-- TODO: add screenshot of referrals list and new referral -->

### 3.6 Messages
**Purpose:** Exchange messages in conversations.
**How to get there:** **Messages**.
**Prerequisites:** Sign in.

1. Select **Messages**.
2. Use **Search messages** to find a conversation.
3. Open a conversation and use **Search conversation** to find text within it.

> **Note:** An offline message can show an offline status until it is sent.

![Figure 7. Messages](docs/images/fig7-messages.png)
<!-- TODO: add screenshot of messages -->

### 3.7 Staff Management
**Purpose:** View staff profiles and manage facility staff.
**How to get there:** **Staff Management**.
**Prerequisites:** Appropriate administrator permissions to add staff.

1. Select **Staff Management**.
2. Open a staff profile to view details or availability.
3. Select **Add Staff Member** to create a facility account.
4. Complete the fields and select **Add Staff Member**.

| Field | Required? | Description / validation rules |
|---|---|---|
| First Name | Yes | Staff member's first name. |
| Last Name | Yes | Staff member's last name. |
| Role | Yes | Select **Nurse**, **Midwife**, or **Admin**. |
| Temporary Password | Yes | At least six characters. |
| Middle Name, Phone Number | No | Optional staff details. |
| Email Address | Yes | Enter a valid email address. |

![Figure 8. Staff management](docs/images/fig8-staff-management.png)
<!-- TODO: add screenshot of staff management and add staff form -->

### 3.8 Settings
**Purpose:** Manage available account and workspace preferences.
**How to get there:** **Settings**.
**Prerequisites:** Sign in.

1. Select **Settings** from the sidebar.
2. Change the options shown for your account.

> TODO: verify – exact settings fields and save actions.

![Figure 9. Settings](docs/images/fig9-settings.png)
<!-- TODO: add screenshot of settings -->

### 3.9 Superadmin Workspace
**Purpose:** Manage facilities, staff, and audit information.
**How to get there:** Sign in as a superadmin; use **Dashboard**, **RHU Management**, **BHS Management**, **Staff Management**, **Audit Trail**, or **Settings**.
**Prerequisites:** Superadmin access.

1. Open **Dashboard** for the overview.
2. Open **RHU Management** or **BHS Management** to view facilities; open a facility for details.
3. Open **Staff Management** to view users and their profiles.
4. Open **Audit Trail** to review recorded activity.

> TODO: verify – facility and user creation/editing controls and restrictions.

![Figure 10. Superadmin workspace](docs/images/fig10-superadmin-workspace.png)
<!-- TODO: add screenshot of superadmin workspace -->

## 4. Account & Profile Management
An administrator can create a staff account with **Add Staff Member**. Use the profile menu for available account actions. If you cannot access your account, open **Contact Admin** from the sign-in area.

> TODO: verify – exact logout, password change, profile editing, and avatar steps.

## 5. Data Synchronization & Backup
Open the online/offline status control to inspect offline memory and synchronization. Keep the app open and sign in again if prompted to sync records saved on this device.

> TODO: verify – exact sync triggers, conflict handling, and whether a user backup or restore feature exists.

## 6. Troubleshooting & FAQ
| Problem | Likely Cause | Solution |
|---|---|---|
| “Your session has expired. Sign in again.” | Session expired. | Sign in again. |
| “Please sign in again to sync” | Saved offline records need a current session. | Reconnect and sign in again. |
| A staff role is rejected. | No valid role was selected. | Choose **Nurse**, **Midwife**, or **Admin**. |
| No mothers match the current view. | Search or filters exclude records. | Select **View All**. |
| An appointment cannot be canceled. | Password missing or incorrect. | Enter your current password and select **Confirm Cancellation**. |

## 7. Glossary
| Term | Meaning |
|---|---|
| Maternal record | A mother's profile and associated care information. |
| Pregnancy | A pregnancy linked to a maternal record. |
| Referral | A handover of care between clinics. |
| RHU | Rural Health Unit. |
| BHS | Barangay Health Station. |
| Offline PIN | Four-digit code used to unlock saved offline access. |
| Audit Trail | Record of system activity available to superadmins. |

## 8. Admin Guidance

### 8.1 Getting Started as an Admin
**Purpose:** Manage care work and staff accounts for your assigned facility.
**How to get there:** On the sign-in page, choose the **Administrator** workspace and sign in. The sidebar labels your role **Administrator**.
**Prerequisites:** An **Admin** account assigned to a facility.

1. Open the app link supplied by your administrator.
2. Choose **Administrator** on the sign-in page.
3. Enter your credentials and sign in.
4. Use the sidebar to open **Dashboard**, **Maternal Records**, **Inter-Clinic Referrals**, **Appointments**, **Messages**, or **Staff Management**.

> **Note:** A non-admin account is directed to its own workspace. The municipal superadmin area is separate; see [3.9](#39-superadmin-workspace).

### 8.2 Admin Dashboard and Clinical Work
**Purpose:** Review facility work and carry out maternal care tasks.
**How to get there:** **Dashboard**, then the relevant clinical module.
**Prerequisites:** Sign in as Admin.

1. Open **Dashboard** to review appointments for your facility.
2. Open **Maternal Records** to create or update mother profiles. Follow [3.3](#33-maternal-records).
3. Open **Appointments** to manage scheduling. Follow [3.4](#34-appointments).
4. Open **Inter-Clinic Referrals** to create or review referrals. Follow [3.5](#35-inter-clinic-referrals).
5. Open **Messages** to use conversations. Follow [3.6](#36-messages).

**Rules & permissions:** The Admin role's displayed permission set includes maternal profile creation and viewing, clinical logs, risk assessment and triage override, prescriptions, referrals, report export, and team management.

### 8.3 Managing Staff Accounts
**Purpose:** Add staff to your facility and find existing accounts.
**How to get there:** **Staff Management**.
**Prerequisites:** Sign in as Admin. Your account must be assigned to the facility.

#### Adding staff
1. Select **Staff Management**.
2. Select **Add Staff Member**.
3. Enter **First Name**, **Last Name**, **Email Address**, and **Temporary Password**.
4. Optionally enter **Middle Name** and **Phone Number**.
5. Select **Role**: **Nurse**, **Midwife**, or **Admin**.
6. Select **Add Staff Member**. The new account is assigned to your current facility.

| Field | Required? | Description / validation rules |
|---|---|---|
| First Name | Yes | Cannot be blank. |
| Last Name | Yes | Cannot be blank. |
| Middle Name | No | Optional. |
| Phone Number | No | Optional; no format rule is shown in the form. |
| Email Address | Yes | Must be a valid email address. |
| Role | Yes | Choose **Nurse**, **Midwife**, or **Admin**. **Nurse** is selected initially. |
| Temporary Password | Yes | At least six characters. |

#### Finding and exporting staff
1. Select **All Staff**, **Active**, **Pending Invites**, or **Deactivated** to narrow the list.
2. Type in **Search by name, email, or PRCS license...** to find a member. The search also matches phone, role, and facility.
3. Use the **Role** and **Status** filters if needed. Select **Reset Filter** to clear them.
4. Select **Refresh staff** to load the latest list.
5. Select **Export CSV** to download the staff currently shown by your filters.
6. Select a staff member's row to open their profile and activity history.

![Figure 11. Admin staff list](docs/images/fig11-admin-staff-list.png)
<!-- TODO: add screenshot of admin staff list with tabs and filters -->

### 8.4 Changing Roles, Passwords, and Account Status
**Purpose:** Maintain staff access.
**How to get there:** **Staff Management** → a staff member's **Actions** menu, or open their profile.
**Prerequisites:** The staff account must already exist; see [8.3](#83-managing-staff-accounts).

#### Changing a role
1. Open the staff member's **Actions** menu and select **Edit Role**.
2. Select **Role**: **Nurse**, **Midwife**, or **Admin**.
3. Select **Save Role**.

#### Resetting a password
1. Open **Actions** and select **Reset Password**.
2. Enter **New Password** with at least six characters.
3. Select **Reset Password**.

#### Deactivating or reactivating an account
1. Open **Actions** and select **Deactivate Account** or **Activate Account**.
2. When deactivating, review the confirmation and select **I understand, deactivate this account**.

> **Warning:** A deactivated staff member loses access until the account is reactivated.

**Rules & permissions:** The staff profile shows the permissions inherited from the selected role. Its permission checkboxes are read-only; changing **Role** changes the displayed preset.

![Figure 12. Admin staff account actions](docs/images/fig12-admin-account-actions.png)
<!-- TODO: add screenshot of staff actions menu and role or password dialog -->

### 8.5 Setting Staff Availability
**Purpose:** Set recurring days and hours for a staff member.
**How to get there:** **Staff Management** → staff profile → **Staff Schedule**.
**Prerequisites:** The staff account must already exist.

1. Open the staff member's profile.
2. Select **Staff Schedule**.
3. Select one or more **Available days**.
4. Set **Start** and **End** under **Available hours**. Select **Add time** for another range.
5. Select **Save Availability**.

| Field | Required? | Description / validation rules |
|---|---|---|
| Available days | Yes | Select at least one recurring day. |
| Start | Yes | Choose the start of each time range. |
| End | Yes | Choose the end of each time range. |

![Figure 13. Staff availability](docs/images/fig13-staff-availability.png)
<!-- TODO: add screenshot of staff schedule dialog -->

## Appendix A. Feature-to-Role Permission Matrix
| Feature | Nurse | Midwife | Admin | Superadmin |
|---|---|---|---|---|
| Staff workspace | Yes | Yes | Yes | TODO: verify |
| Create staff account | TODO: verify | TODO: verify | Yes | TODO: verify |
| Facility management | No | No | No | Yes |
| Audit Trail | No | No | No | Yes |
| Maternal record actions | Assigned permissions | Assigned permissions | Assigned permissions | TODO: verify |
