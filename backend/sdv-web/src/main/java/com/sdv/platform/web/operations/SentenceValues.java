package com.sdv.platform.web.operations;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Task 0126: the values a code's sentence was filled with, read back from the sentence by the code's own template
 * ("The disk of {path} is {used}% full." and "The disk of /data is 91% full." give path=/data, used=91). platform-core
 * keeps only the filled sentence of a check, so this is how its values reach the screen, which picks its own words
 * for the code. A sentence that doesn't follow its template gives no values: the screen then shows the code's words
 * without them, never a sentence of the server's.
 */
final class SentenceValues {
    private static final Pattern PLACEHOLDER = Pattern.compile("\\{([A-Za-z][A-Za-z0-9]*)}");

    private SentenceValues() { }

    /** The placeholders of a template, in order, each once. */
    static List<String> names(String template) {
        List<String> names = new ArrayList<>();
        if (template == null) return names;
        Matcher m = PLACEHOLDER.matcher(template);
        while (m.find()) if (!names.contains(m.group(1))) names.add(m.group(1));
        return names;
    }

    /** The values of the placeholders, or an empty map when the sentence doesn't follow the template. */
    static Map<String, String> of(String template, String sentence) {
        Map<String, String> values = new LinkedHashMap<>();
        if (template == null || sentence == null) return values;
        StringBuilder regex = new StringBuilder("^");
        List<String> order = new ArrayList<>();
        Matcher m = PLACEHOLDER.matcher(template);
        int at = 0;
        while (m.find()) {
            regex.append(Pattern.quote(template.substring(at, m.start()))).append("(.*?)");
            order.add(m.group(1));
            at = m.end();
        }
        regex.append(Pattern.quote(template.substring(at))).append('$');
        Matcher filled = Pattern.compile(regex.toString(), Pattern.DOTALL).matcher(sentence);
        if (!filled.matches()) return values;
        for (int i = 0; i < order.size(); i++) {
            String name = order.get(i);
            String value = filled.group(i + 1);
            // The same placeholder twice must have the same value; otherwise the sentence isn't the template's.
            if (values.containsKey(name) && !values.get(name).equals(value)) return new LinkedHashMap<>();
            values.put(name, value);
        }
        return values;
    }

    /** The values of a cause and a fix together; empty when either doesn't follow its template. */
    static Map<String, String> of(String causeTemplate, String cause, String fixTemplate, String fix) {
        Map<String, String> all = new LinkedHashMap<>();
        for (String[] pair : new String[][]{{causeTemplate, cause}, {fixTemplate, fix}}) {
            if (names(pair[0]).isEmpty()) continue; // nothing to read
            Map<String, String> found = of(pair[0], pair[1]);
            if (found.isEmpty()) return new LinkedHashMap<>();
            for (Map.Entry<String, String> e : found.entrySet()) {
                if (all.containsKey(e.getKey()) && !all.get(e.getKey()).equals(e.getValue())) return new LinkedHashMap<>();
                all.put(e.getKey(), e.getValue());
            }
        }
        return all;
    }
}
