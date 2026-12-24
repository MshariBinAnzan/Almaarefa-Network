(function () {
  if (!window.I18n) return;

  window.I18n.register('auth', {
    en: {
      // Page titles
      loginPageTitle: 'Sign In — ALMAAREFA Network',
      registerPageTitle: 'Register — ALMAAREFA Network',
      resetPageTitle: 'Reset Password — ALMAAREFA Network',

      // Brand / Shared Auth Hero
      brandUniversity: 'ALMAAREFA UNIVERSITY',
      brandNetwork: 'ALMAAREFA Network',
      brandShort: 'ALMAAREFA',
      universityName: 'Almaarefa University',
      backToSignIn: '← Back to Sign In',

      // Login Hero
      loginBadge: 'Verified Digital Campus',
      loginHeroEyebrow: 'Almaarefa University · Network',
      loginHeroTitle: 'Your verified academic & campus community in one place.',
      loginHeroDesc:
        'Collaborate across official course groups, discover student clubs, share lecture resources, and follow campus events—exclusively for verified Almaarefa students and faculty.',
      loginCard1Title: 'OTP-Verified Access',
      loginCard1Body:
        'Protected exclusively for <span class="font-semibold text-inverse">@student.um.edu.sa</span> university accounts.',
      loginCard2Title: '14 Academic Majors',
      loginCard2Body:
        'Connecting Medicine, Pharmacy, Applied Sciences, Computing & Business.',
      loginCard3Title: 'Course Chats, Study Files & Student Clubs',
      loginCard3Live: 'Live',
      loginCard3Body:
        'Real-time peer discussions, moderated channels, and verified campus calendars without external distractions.',
      loginHeroFooterLeft: 'University Privacy & Academic Integrity',

      // Login Form
      welcomeBack: 'Welcome back',
      signInSubtitle: 'Sign in with your official Almaarefa University email',
      resetPassHeading: 'Reset your password',
      resetPassSubtitle: 'Enter your @student.um.edu.sa email to receive a reset link',
      verifyEmailHeading: 'Verify your email',
      verifyOtpSentTo: 'Enter the OTP code sent to',
      universityEmailLabel: 'University Email Address',
      emailMustEndWith: 'Must end with <strong>@student.um.edu.sa</strong>',
      passwordLabel: 'Password',
      forgotPasswordLink: 'Forgot password?',
      signInSubmit: 'Sign In to Campus Network',
      signingIn: 'Signing in…',
      sendResetLink: 'Send Password Reset Link',
      sendingResetLink: 'Sending Reset Link…',
      otpLabel: '6-Digit Verification Code',
      verifyAndSignIn: 'Verify Email & Sign In',
      verifying: 'Verifying…',
      resendOtpBtn: 'Resend OTP code',
      newStudentPrompt: 'New student at Almaarefa University?',
      createVerifiedAccount: 'Create verified student account',

      // Login JS notices & errors
      sessionExpired: 'Your session has expired. Please sign in again.',
      registeredConfirm:
        'Account created! Please check your @student.um.edu.sa inbox to verify your email before signing in.',
      resetSuccessNotice:
        'Your password has been reset successfully. You can now sign in with your new password.',
      deactivatedNotice:
        'Your account has been deactivated. Contact Technical Support if you need to reactivate it.',
      emailNotConfirmedOtp:
        'Your email is not verified yet. Enter the OTP code sent to your university email.',
      unableSignIn: 'Unable to sign in. Please verify your credentials.',
      resetLinkSent:
        'If an account exists for that email, a password reset link has been sent to your inbox.',
      unableResetEmail: 'Unable to send password reset email.',
      openResetPage: 'Open Reset Password Page',
      localDevResetLabel: 'Local Dev Mode Reset Link:',
      localDevOtpLabel: 'Local Dev Mode OTP:',
      localDevUseOtpPrefix: 'Use code',
      localDevUseOtpSuffix: 'to verify.',
      freshOtpSent: 'A fresh OTP code has been sent to your email.',
      failedResendOtp: 'Failed to resend OTP code.',
      enterOtpError: 'Please enter the verification code sent to your email.',
      invalidOtpError: 'Invalid or expired verification code.',

      // Register Hero
      registerBadge: '2-Step Email OTP',
      registerHeroEyebrow: 'Join ALMAAREFA Network',
      registerHeroTitle: 'Connect with peers across your college and courses.',
      registerHeroDesc:
        'Verify your university identity in seconds to unlock official course discussions, shared study libraries, student clubs, and campus events.',
      registerCard1Title: 'Verified Academic Badge',
      registerCard1Body:
        'Every student receives an academic gold verified badge upon OTP confirmation.',
      registerCard2Title: 'All 14 Majors Supported',
      registerCard2Body:
        'Tailored across Medicine, Pharmacy, Applied Sciences, Engineering & Business.',
      registerCard3Title: 'Safe, Moderated Academic Space',
      registerCard3Body:
        'Zero outside spam. Course materials, club announcements, and live rooms stay focused on student success.',
      registerFooterLeft: 'Exclusive @student.um.edu.sa Verification',

      // Register Form
      createStudentAccount: 'Create Student Account',
      registerSubtitle: 'Join the verified Almaarefa University campus network',
      registerOtpSubtitle: 'Enter the verification code sent to',
      fullNameLabel: 'Full Name',
      fullNamePlaceholder: 'Turki Al-Harbi',
      studentIdLabel: 'Student ID',
      studentIdPlaceholder: 'Enter your Student ID',
      academicMajorLabel: 'Academic Major',
      retryBtn: 'Retry',
      loadingMajors: 'Loading academic majors…',
      loadingDepartments: 'Loading departments…',
      noDepartmentsAvailable: 'No departments available',
      selectMajorPlaceholder: 'Select your academic major…',
      failedLoadDepartments: 'Failed to load departments',
      unableLoadDepartments: 'Unable to load academic departments from server.',
      registerEmailLabel: 'University Email (@student.um.edu.sa)',
      registerPasswordLabel: 'Password (min 8 chars, letter + number)',
      sendVerificationCode: 'Send Verification Code',
      sendingVerificationCode: 'Sending Verification Code…',
      verifyAndAccessCampus: 'Verify & Access Campus',
      verifyingCode: 'Verifying Code…',
      resendCode: 'Resend code',
      resendCodeCooldown: 'Resend code ({seconds}s)',
      useDifferentEmail: 'Use a different email',
      otpSentSuccess: 'A verification OTP has been sent to your @student.um.edu.sa email.',
      newOtpSentSuccess: 'A new verification OTP has been sent to your university email.',
      unableResendCode: 'Unable to resend verification code.',
      fullNameMinErr: 'Full name must be at least 2 characters.',
      selectDepartmentErr: 'Please select your academic department.',
      accountVerifiedRedirect: 'Account verified! Redirecting to campus dashboard…',
      registrationFailed: 'Registration failed. Please try again.',
      emailVerifiedEntering: 'Email verified! Entering ALMAAREFA Network…',

      // Reset Password Page
      resetBadge: 'Account Recovery',
      resetHeroEyebrow: 'Almaarefa Security',
      resetHeroTitle: 'Securely restore access to your campus account.',
      resetHeroDesc:
        'Choose a strong password with at least 8 characters, including letters and numbers, to keep your academic profile and course chats protected.',
      resetCardTitle: 'Session Protection',
      resetCardBody:
        'Updating your password automatically refreshes your security credentials across ALMAAREFA Network.',
      resetFooterRight: 'Verified Campus Platform',
      setNewPasswordHeading: 'Set New Password',
      setNewPasswordSubtitle: 'Choose a strong new password for your ALMAAREFA Network account.',
      goToSignIn: 'Go to Sign In →',
      newPasswordLabel: 'New Password (min 8 chars, letter + number)',
      confirmNewPasswordLabel: 'Confirm New Password',
      updatePasswordBtn: 'Update Password',
      updatingPasswordBtn: 'Updating Password…',
      invalidResetLink:
        'Invalid or missing password reset link. Please request a new reset email from the Sign In page.',
      passwordsDoNotMatch: 'Passwords do not match.',
      passwordUpdatedRedirect: 'Your password has been updated! Redirecting you to Sign In…',
      unableResetPassword: 'Unable to reset password. The reset link may have expired.',
    },
    ar: {
      // Page titles
      loginPageTitle: 'تسجيل الدخول — ALMAAREFA Network',
      registerPageTitle: 'إنشاء حساب — ALMAAREFA Network',
      resetPageTitle: 'إعادة تعيين كلمة المرور — ALMAAREFA Network',

      // Brand / Shared Auth Hero
      brandUniversity: 'جامعة المعرفة',
      brandNetwork: 'ALMAAREFA Network',
      brandShort: 'ALMAAREFA',
      universityName: 'جامعة المعرفة',
      backToSignIn: '→ العودة إلى تسجيل الدخول',

      // Login Hero
      loginBadge: 'حرم جامعي رقمي موثق',
      loginHeroEyebrow: 'جامعة المعرفة · الشبكة الطلابية',
      loginHeroTitle: 'مجتمعك الأكاديمي والجامعي الموثق في مكان واحد.',
      loginHeroDesc:
        'تعاون ضمن مجموعات المقررات الرسمية، واستكشف الأندية الطلابية، وشارك الملفات الدراسية، وتابع الفعاليات الجامعية — حصرياً لطلاب ومنسوبي جامعة المعرفة الموثقين.',
      loginCard1Title: 'دخول موثق برمز التحقق',
      loginCard1Body:
        'محمي ومخصص حصرياً لحسابات الجامعة <span dir="ltr" class="font-semibold text-inverse">@student.um.edu.sa</span>.',
      loginCard2Title: '14 تخصصاً أكاديمياً',
      loginCard2Body:
        'تجمع الطب، والصيدلة، والعلوم التطبيقية، والحوسبة، والأعمال.',
      loginCard3Title: 'محادثات المقررات، الملفات الدراسية والأندية الطلابية',
      loginCard3Live: 'مباشر',
      loginCard3Body:
        'نقاشات فورية بين الزملاء، وقنوات بإشراف أكاديمي، وتقويم فعاليات موثق بعيداً عن المشتتات.',
      loginHeroFooterLeft: 'خصوصية الجامعة والنزاهة الأكاديمية',

      // Login Form
      welcomeBack: 'مرحباً بعودتك',
      signInSubtitle: 'سجّل الدخول ببريدك الجامعي الرسمي في جامعة المعرفة',
      resetPassHeading: 'استعادة كلمة المرور',
      resetPassSubtitle: 'أدخل بريدك الجامعي @student.um.edu.sa لاستلام رابط إعادة التعيين',
      verifyEmailHeading: 'تأكيد البريد الإلكتروني',
      verifyOtpSentTo: 'أدخل رمز التحقق المرسل إلى',
      universityEmailLabel: 'البريد الإلكتروني الجامعي',
      emailMustEndWith: 'يجب أن ينتهي بـ <strong dir="ltr">@student.um.edu.sa</strong>',
      passwordLabel: 'كلمة المرور',
      forgotPasswordLink: 'نسيت كلمة المرور؟',
      signInSubmit: 'تسجيل الدخول إلى الشبكة الجامعية',
      signingIn: 'جارٍ تسجيل الدخول…',
      sendResetLink: 'إرسال رابط استعادة كلمة المرور',
      sendingResetLink: 'جارٍ إرسال الرابط…',
      otpLabel: 'رمز التحقق المكوّن من 6 أرقام',
      verifyAndSignIn: 'تأكيد البريد والدخول',
      verifying: 'جارٍ التحقق…',
      resendOtpBtn: 'إعادة إرسال رمز التحقق',
      newStudentPrompt: 'طالب جديد في جامعة المعرفة؟',
      createVerifiedAccount: 'إنشاء حساب طالب موثق',

      // Login JS notices & errors
      sessionExpired: 'انتهت صلاحية جلستك. يرجى تسجيل الدخول مرة أخرى.',
      registeredConfirm:
        'تم إنشاء الحساب! يرجى مراجعة بريدك @student.um.edu.sa لتأكيد حسابك قبل تسجيل الدخول.',
      resetSuccessNotice:
        'تم تحديث كلمة المرور بنجاح. يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.',
      deactivatedNotice:
        'تم تعطيل حسابك. تواصل مع الدعم الفني إذا كنت بحاجة لإعادة تفعيله.',
      emailNotConfirmedOtp:
        'لم يتم تأكيد بريدك الإلكتروني بعد. أدخل رمز التحقق المرسل إلى بريدك الجامعي.',
      unableSignIn: 'تعذر تسجيل الدخول. يرجى التأكد من صحة البيانات.',
      resetLinkSent:
        'إذا كان هناك حساب مرتبط بهذا البريد، فقد تم إرسال رابط استعادة كلمة المرور إلى بريدك.',
      unableResetEmail: 'تعذر إرسال رسالة استعادة كلمة المرور.',
      openResetPage: 'فتح صفحة إعادة تعيين كلمة المرور',
      localDevResetLabel: 'رابط الاستعادة (وضع التطوير):',
      localDevOtpLabel: 'رمز التحقق (وضع التطوير):',
      localDevUseOtpPrefix: 'استخدم الرمز',
      localDevUseOtpSuffix: 'للتأكيد.',
      freshOtpSent: 'تم إرسال رمز تحقق جديد إلى بريدك الإلكتروني.',
      failedResendOtp: 'فشل إعادة إرسال رمز التحقق.',
      enterOtpError: 'يرجى إدخال رمز التحقق المرسل إلى بريدك الإلكتروني.',
      invalidOtpError: 'رمز التحقق غير صحيح أو منتهي الصلاحية.',

      // Register Hero
      registerBadge: 'تحقق ثنائي عبر البريد',
      registerHeroEyebrow: 'انضم إلى ALMAAREFA Network',
      registerHeroTitle: 'تواصل مع زملائك في كليتك ومقرراتك الدراسية.',
      registerHeroDesc:
        'وثّق هويتك الجامعية في ثوانٍ للوصول إلى نقاشات المقررات الرسمية، ومكتبات الملفات الدراسية، والأندية الطلابية، وفعاليات الحرم الجامعي.',
      registerCard1Title: 'شارة توثيق أكاديمية',
      registerCard1Body:
        'يحصل كل طالب على شارة التوثيق الذهبية فور تأكيد رمز التحقق الجامعي.',
      registerCard2Title: 'دعم لجميع التخصصات الـ14',
      registerCard2Body:
        'مصمم لتخصصات الطب، والصيدلة، والعلوم التطبيقية، والهندسة، والأعمال.',
      registerCard3Title: 'بيئة أكاديمية آمنة ومنظمة',
      registerCard3Body:
        'خالٍ من الإعلانات الخارجية؛ كل المقررات والأندية والغرف المباشرة تركز على نجاح الطالب.',
      registerFooterLeft: 'توثيق حصري عبر @student.um.edu.sa',

      // Register Form
      createStudentAccount: 'إنشاء حساب طالب',
      registerSubtitle: 'انضم إلى شبكة جامعة المعرفة الموثقة',
      registerOtpSubtitle: 'أدخل رمز التحقق المرسل إلى',
      fullNameLabel: 'الاسم الكامل',
      fullNamePlaceholder: 'تركي الحربي',
      studentIdLabel: 'الرقم الجامعي',
      studentIdPlaceholder: 'أدخل رقمك الجامعي',
      academicMajorLabel: 'التخصص الأكاديمي',
      retryBtn: 'إعادة المحاولة',
      loadingMajors: 'جارٍ تحميل التخصصات الأكاديمية…',
      loadingDepartments: 'جارٍ تحميل الأقسام…',
      noDepartmentsAvailable: 'لا توجد أقسام متاحة',
      selectMajorPlaceholder: 'اختر تخصصك الأكاديمي…',
      failedLoadDepartments: 'تعذر تحميل التخصصات',
      unableLoadDepartments: 'تعذر تحميل الأقسام الأكاديمية من الخادم.',
      registerEmailLabel: 'البريد الجامعي (@student.um.edu.sa)',
      registerPasswordLabel: 'كلمة المرور (8 أحرف على الأقل، حرف ورقم)',
      sendVerificationCode: 'إرسال رمز التحقق',
      sendingVerificationCode: 'جارٍ إرسال رمز التحقق…',
      verifyAndAccessCampus: 'تأكيد والدخول إلى الشبكة',
      verifyingCode: 'جارٍ التحقق من الرمز…',
      resendCode: 'إعادة إرسال الرمز',
      resendCodeCooldown: 'إعادة إرسال الرمز ({seconds} ث)',
      useDifferentEmail: 'استخدام بريد إلكتروني آخر',
      otpSentSuccess: 'تم إرسال رمز التحقق إلى بريدك @student.um.edu.sa.',
      newOtpSentSuccess: 'تم إرسال رمز تحقق جديد إلى بريدك الجامعي.',
      unableResendCode: 'تعذر إعادة إرسال رمز التحقق.',
      fullNameMinErr: 'يجب أن يتكون الاسم الكامل من حرفين على الأقل.',
      selectDepartmentErr: 'يرجى اختيار تخصصك الأكاديمي.',
      accountVerifiedRedirect: 'تم تأكيد الحساب! جارٍ التوجيه إلى الصفحة الرئيسية…',
      registrationFailed: 'فشل إنشاء الحساب. يرجى المحاولة مرة أخرى.',
      emailVerifiedEntering: 'تم تأكيد البريد! جارٍ الدخول إلى ALMAAREFA Network…',

      // Reset Password Page
      resetBadge: 'استعادة الحساب',
      resetHeroEyebrow: 'أمان جامعة المعرفة',
      resetHeroTitle: 'استعد الوصول إلى حسابك الجامعي بأمان.',
      resetHeroDesc:
        'اختر كلمة مرور قوية من 8 أحرف على الأقل تتضمن حروفاً وأرقاماً لحماية ملفك الأكاديمي ومحادثات المقررات.',
      resetCardTitle: 'حماية الجلسة',
      resetCardBody:
        'تحديث كلمة المرور يجدد بيانات الأمان تلقائياً عبر ALMAAREFA Network.',
      resetFooterRight: 'منصة جامعية موثقة',
      setNewPasswordHeading: 'تعيين كلمة مرور جديدة',
      setNewPasswordSubtitle: 'اختر كلمة مرور قوية جديدة لحسابك في ALMAAREFA Network.',
      goToSignIn: 'الانتقال إلى تسجيل الدخول ←',
      newPasswordLabel: 'كلمة المرور الجديدة (8 أحرف على الأقل، حرف ورقم)',
      confirmNewPasswordLabel: 'تأكيد كلمة المرور الجديدة',
      updatePasswordBtn: 'تحديث كلمة المرور',
      updatingPasswordBtn: 'جارٍ تحديث كلمة المرور…',
      invalidResetLink:
        'رابط إعادة تعيين كلمة المرور غير صالح أو مفقود. يرجى طلب رابط جديد من صفحة تسجيل الدخول.',
      passwordsDoNotMatch: 'كلمتا المرور غير متطابقتين.',
      passwordUpdatedRedirect: 'تم تحديث كلمة المرور! جارٍ التوجيه إلى تسجيل الدخول…',
      unableResetPassword: 'تعذر إعادة تعيين كلمة المرور. قد يكون الرابط منتهي الصلاحية.',
    },
  });
})();
