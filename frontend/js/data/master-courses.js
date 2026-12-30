(function () {
  function cleanCourseCode(raw) {
    return String(raw || '')
      .trim()
      .replace(/\s+/g, ' ')
      .toUpperCase();
  }

  function normalizeCourseCode(raw) {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
  }

  function looksLikeCourseCode(query) {
    const trimmed = String(query || '').trim();
    if (!trimmed) return false;
    return /^[A-Za-z]{2,8}\s*-?\s*\d{2,4}[A-Za-z]?$/.test(trimmed);
  }

  const RAW_COURSES = [
    { code: 'ISLAM 102', name: 'Social System in Islam' },
    { code: 'COMP 100', name: 'Computer Essentials' },
    { code: 'COMP 212', name: 'Computer algorithms: analysis & design' },
    { code: 'COMP 491', name: 'Selected topics in computer science' },
    { code: 'HIS 491', name: 'Selected Topics in HIS' },
    { code: 'INFO 211', name: 'E-Business Essentials' },
    { code: 'INFO 242', name: 'IS Analysis and Design' },
    { code: 'INFO 351', name: 'Data Communic. & Computer Network' },
    { code: 'INFO 491', name: 'Selected Topics in IS' },
    { code: 'MATH 102', name: 'Calculus-II' },
    { code: 'COMP 229', name: 'Visual programing' },
    { code: 'COMP 351', name: 'Database system concepts' },
    { code: 'COMP 352', name: 'Database syst. Design & implementation' },
    { code: 'COMP 425', name: 'Informaton security' },
    { code: 'INFO 232', name: 'Database Systems' },
    { code: 'INFO 482', name: 'Information Security' },
    { code: 'ENGR 204', name: 'Dynamics' },
    { code: 'COMP 221', name: 'Computer Organization & Architect.' },
    { code: 'COMP 225', name: 'Operating Systems' },
    { code: 'HIS 420', name: 'Medical Imaging' },
    { code: 'INFO 461', name: 'Decision Support Systems' },
    { code: 'ENGR 203', name: 'Statics' },
    { code: 'ENGL 106', name: 'English for Engineering' },
    { code: 'COMP 331', name: 'Concepts of programming languages' },
    { code: 'IE 342', name: 'Introduction to Manufacturing Technology' },
    { code: 'COMP 321', name: 'Computer networks' },
    { code: 'COMP 341', name: 'Software engineering' },
    { code: 'HIS 410', name: 'E-Health and Telemedicine' },
    { code: 'BUSN 212', name: 'Principles of Accounting' },
    { code: 'INFO 411', name: 'E-Business Strategy and Transformation' },
    { code: 'PHYS 102', name: 'General physics-II' },
    { code: 'COMP 426', name: 'Internet technology & web design' },
    { code: 'HIS 481', name: 'Human Computer Interaction' },
    { code: 'INFO 312', name: 'E-BUSINESS PROGRAMING' },
    { code: 'INFO 495', name: 'IS Strategy and Management' },
    { code: 'EE 331', name: 'Electric Circuit and Drives' },
    { code: 'BUSN 201', name: 'Introduction to Business' },
    { code: 'INFO 331', name: 'Database Development' },
    { code: 'ETHICS 431', name: 'Ethics in computing' },
    { code: 'IE 301', name: 'Design Of Experim.' },
    { code: 'IE 311', name: 'Industrial Operation Mangement-1' },
    { code: 'HIS 402', name: 'Health Information Management' },
    { code: 'BUSN 402', name: 'International Business' },
    { code: 'INFO 201', name: 'Introduction to Information Systems' },
    { code: 'INFO 361', name: 'OPERATIONS RESEARCH' },
    { code: 'MATH 301', name: 'Calculus-III' },
    { code: 'STAT 103', name: 'Statistical methods' },
    { code: 'MATH 101', name: 'Calculus-I' },
    { code: 'COMP 201', name: 'Computer for Health Sciences' },
    { code: 'COMP 470', name: 'Computer graphics' },
    { code: 'IE 321', name: 'Industrial Operation Research-1' },
    { code: 'COMP 220', name: 'Computer Programming for Engineers' },
    { code: 'COMP 211', name: 'Data Structures' },
    { code: 'COMP 444', name: 'Software project manag & quality assur.' },
    { code: 'INFO 372', name: 'Inform. Systems Project Manag.' },
    { code: 'INFO 401', name: 'Enterprise Information Systems' },
    { code: 'MATH 251', name: 'Disceret mathematics' },
    { code: 'COMP 111', name: 'Computer Programming-I' },
    { code: 'COMP 112', name: 'Computer Programming-II' },
    { code: 'HIS 495', name: 'Medical Coding and Classification' },
    { code: 'INFO 342', name: 'Inform. Systems Implement. &Testing' },
    { code: 'ENGR 201', name: 'Engineering Drawing' },
    { code: 'MATH 441', name: 'Linear algebra' },
    { code: 'COMP 423', name: 'Distributed systems' },
    { code: 'BUSN 301', name: 'Marketing Principles' },
    { code: 'BUSN 302', name: 'Human Resource Management' },
    { code: 'ME 301', name: 'Thermo-Fluid Princ.' },
    { code: 'HIS 210', name: 'Introd. to Health Information Systems' },
  ];

  const COURSES = RAW_COURSES.map((item) => ({
    code: item.code,
    name: item.name,
    normalizedCode: normalizeCourseCode(item.code),
    label: `${item.code} - ${item.name}`,
  })).sort((a, b) => a.code.localeCompare(b.code, 'en', { sensitivity: 'base' }));

  function filterCourses(query, list = COURSES) {
    const q = String(query || '').trim();
    const source = Array.isArray(list) ? list : COURSES;
    if (!q) return source.slice();

    const qLower = q.toLowerCase();
    const qNorm = normalizeCourseCode(q);

    const scored = [];
    for (const item of source) {
      const codeLower = String(item.code || '').toLowerCase();
      const nameLower = String(item.name || '').toLowerCase();
      const labelLower = String(item.label || `${item.code} - ${item.name}`).toLowerCase();
      const itemNorm = item.normalizedCode || normalizeCourseCode(item.code);

      let rank = -1;
      if (codeLower.startsWith(qLower) || (qNorm && itemNorm.startsWith(qNorm))) {
        rank = 0;
      } else if (codeLower.includes(qLower) || (qNorm && itemNorm.includes(qNorm))) {
        rank = 1;
      } else if (nameLower.startsWith(qLower)) {
        rank = 2;
      } else if (nameLower.includes(qLower) || labelLower.includes(qLower)) {
        rank = 3;
      }

      if (rank >= 0) {
        scored.push({ item, rank });
      }
    }

    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return String(a.item.code || '').localeCompare(String(b.item.code || ''), 'en', {
        sensitivity: 'base',
      });
    });

    return scored.map((entry) => entry.item);
  }

  function findExistingGroupByCode(code, classGroups) {
    const targetNorm = normalizeCourseCode(code);
    if (!targetNorm || !Array.isArray(classGroups)) return null;

    for (const g of classGroups) {
      const groupNorm = normalizeCourseCode(g?.courseCode || '');
      if (groupNorm && groupNorm === targetNorm) {
        return g;
      }
      const titleMatch = String(g?.title || '').match(/^([A-Za-z]+\s*-?\s*\d+[A-Za-z]?)\b/);
      if (titleMatch && normalizeCourseCode(titleMatch[1]) === targetNorm) {
        return g;
      }
    }
    return null;
  }

  window.MasterCourseCatalog = {
    COURSES,
    cleanCourseCode,
    normalizeCourseCode,
    looksLikeCourseCode,
    filterCourses,
    findExistingGroupByCode,
  };
})();
