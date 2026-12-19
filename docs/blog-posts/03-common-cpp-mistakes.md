---
title: "Four Common Beginner Mistakes in C++"
category: Tutorial
summary: Integer overflow, slow input and output, uninitialized variables and off-by-one errors. For each one you see the wrong code, why it fails, and the fixed code.
---

Most of my Wrong Answer and Time Limit Exceeded verdicts in first year came from four mistakes. The idea was right, and a small detail in the code broke it. For each one, this post shows the wrong code, why it fails, and the fix.

## 1. Integer overflow

Read two numbers and print their product. Try it by hand with $a = 100000$ and $b = 100000$. The product is $10^{10}$, which is ten billion.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int a, b;
    cin >> a >> b;
    int product = a * b;
    cout << product << "\n";
}
```

Input:

```text
100000 100000
```

Output:

```text
1410065408
```

That is not ten billion. An `int` stores values only up to $2^{31} - 1$, which is about $2.1 \cdot 10^9$. When a result goes past that limit, it is called an overflow. The extra part is lost and you get a wrong number, sometimes even a negative one.

The fix is `long long`, which holds values up to about $9.2 \cdot 10^{18}$. Note that it is not enough to change only the result variable. In `long long p = a * b;` the multiplication still happens in `int` and overflows before it is stored. The values being multiplied must be `long long` too.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    long long a, b;
    cin >> a >> b;
    long long product = a * b;
    cout << product << "\n";
}
```

Output for the same input:

```text
10000000000
```

A simple habit: look at the constraints, estimate the largest possible answer, and use `long long` whenever it can pass $2 \cdot 10^9$.

## 2. Slow input and output

Read $N$ numbers and print each one doubled, one per line. With $N = 3$ and the numbers `1 2 3`, you print `2`, `4` and `6`.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    for (int i = 0; i < n; i++) {
        int x;
        cin >> x;
        cout << 2 * x << endl;
    }
}
```

This code is correct on small tests. With $N = 10^6$ it can get Time Limit Exceeded. There are two reasons. By default, `cin` and `cout` stay in step with the older C functions `scanf` and `printf`, which costs time on every read. And `endl` does two things: it prints a new line and it flushes the output. Flushing means forcing the output to be written out right away, and doing that a million times is slow.

The fix is two lines at the start of `main`, and `"\n"` in place of `endl`.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n;
    cin >> n;
    for (int i = 0; i < n; i++) {
        int x;
        cin >> x;
        cout << 2 * x << "\n";
    }
}
```

Input:

```text
3
1 2 3
```

Output:

```text
2
4
6
```

After `ios::sync_with_stdio(false);`, do not mix `cin` with `scanf` or `cout` with `printf` in the same program.

## 3. Uninitialized variables

Read $N$ numbers and print their sum. For `5 6 7` the sum is 18.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    int sum;
    for (int i = 0; i < n; i++) {
        int x;
        cin >> x;
        sum += x;
    }
    cout << sum << "\n";
}
```

A variable is uninitialized when you create it without giving it a starting value. Inside a function, `int sum;` holds whatever value was left in that memory. On your computer it may happen to be 0, so the sample passes. On the judge it may not, and you get Wrong Answer. Always give a starting value.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    int sum = 0;
    for (int i = 0; i < n; i++) {
        int x;
        cin >> x;
        sum += x;
    }
    cout << sum << "\n";
}
```

Input:

```text
3
5 6 7
```

Output:

```text
18
```

The same rule applies to arrays inside a function. Write `vector<int> cnt(n, 0);` or `int cnt[100] = {};` so every value starts at 0.

## 4. Off-by-one errors

An off-by-one error is a loop or index that is wrong by exactly one: it starts one place too late, or stops one place too early or too late. Here we sum an array that is stored from index 0.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<int> a(n);
    for (int i = 0; i < n; i++) cin >> a[i];
    int sum = 0;
    for (int i = 1; i < n; i++) sum += a[i];
    cout << sum << "\n";
}
```

Output for `3` and `5 6 7`:

```text
13
```

The loop starts at 1, so it skips `a[0]`, which is 5. The answer comes out as 13 instead of 18. The opposite mistake, `i <= n`, reads `a[n]`, which is outside the array and can give Runtime Error.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<int> a(n);
    for (int i = 0; i < n; i++) cin >> a[i];
    int sum = 0;
    for (int i = 0; i < n; i++) sum += a[i];
    cout << sum << "\n";
}
```

Output:

```text
18
```

If the array starts at index 0, loops go `for (int i = 0; i < n; i++)`. Then check the first and last values of `i` by hand.

## Practice tips

- Solve a few problems where the answer is a product or a large sum, and estimate the largest answer before choosing the type.
- Keep a template file that already has the two fast input lines, and start every solution from it.
- When a loop looks right but the answer is off, print the value of `i` and the array element on the first and last steps for a tiny input.
