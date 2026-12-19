---
title: "Binary Search: Find an Answer by Halving"
category: Tutorial
summary: Search a sorted array in O(log N) steps by cutting the search range in half each time. A worked counting problem, with a careful loop you can trust and the C++ library functions that do the same job.
---

Suppose a friend picks a number from 1 to 100 and says "higher" or "lower" after each guess. If you always guess the middle of what is left, you need at most 7 guesses. That is binary search: each guess cuts the range in half. This post applies it to a sorted array, then solves one full problem.

## Start by hand

Here is a sorted array, with positions from 0.

| Position | 0 | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|---|
| Value | 2 | 3 | 5 | 7 | 11 | 13 |

Question: how many values are at most 6? The answer is 3: the values 2, 3 and 5.

Another way to say this: find the first position whose value is greater than 6. That position is 3, and because positions start at 0, it is also the count of values before it.

Let us find position 3 without checking every value. We keep a range of positions where the answer can be. We call the start `lo` and the end `hi`. At first, `lo = 0` and `hi = 6`, because the answer could be anywhere, or even past the end if every value is small.

1. The middle is $(0 + 6) / 2 = 3$. The value there is 7, which is greater than 6. So the answer is position 3 or earlier. Set `hi = 3`.
2. The middle is $(0 + 3) / 2 = 1$. The value is 3, which is not greater than 6. So the answer is after position 1. Set `lo = 2`.
3. The middle is $(2 + 3) / 2 = 2$. The value is 5, not greater than 6. Set `lo = 3`.
4. Now `lo` and `hi` are both 3. The range has one place left, so the answer is 3.

We looked at 3 values instead of 6. For an array of $10^6$ values, binary search needs about 20 looks, because $2^{20}$ is about $10^6$. We say it runs in $O(\log N)$ time, which means the steps grow like the number of times you can halve $N$.

## The idea

Binary search works when the array splits into two parts: a left part where a condition is false and a right part where it is true. Here the condition is "value is greater than 6". It is false for 2, 3 and 5 and true for 7, 11 and 13. Sorting makes this split possible.

The loop keeps one promise: the answer is always somewhere between `lo` and `hi`. Each step looks at the middle. If the condition is true there, the answer is at the middle or before it, so `hi = mid`. If it is false, the answer is after the middle, so `lo = mid + 1`. When `lo` equals `hi`, only one place is left, and that is the answer.

## Worked problem

> You are given $N$ integers and $Q$ questions. Each question gives a value $x$. For each one, print how many of the integers are at most $x$.
>
> **Constraints.** $1 \le N, Q \le 2 \cdot 10^5$, $1 \le a_i, x \le 10^9$.

Checking every number for every question takes $N \cdot Q = 4 \cdot 10^{10}$ steps, far too slow.

The array does not change between questions, so we sort it once in $O(N \log N)$. Then each question is one binary search, $O(\log N)$, like the example.

```cpp
#include <bits/stdc++.h>
using namespace std;

int countAtMost(const vector<int> &a, int x) {
    int lo = 0, hi = a.size();
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (a[mid] > x) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);
    int n, q;
    cin >> n >> q;
    vector<int> a(n);
    for (auto &v : a) cin >> v;
    sort(a.begin(), a.end());
    while (q--) {
        int x;
        cin >> x;
        cout << countAtMost(a, x) << "\n";
    }
}
```

Input:

```text
6 4
7 2 13 5 11 3
6
1
13
100
```

Output:

```text
3
0
6
6
```

The first question matches our hand example. For $x = 1$, every value is greater, so the loop keeps moving `hi` left and stops at 0. For $x = 13$ and $x = 100$, no value is greater, so `lo` moves to the end and the answer is 6. Always test these two cases, nothing found and everything found.

We wrote `lo + (hi - lo) / 2` instead of `(lo + hi) / 2`. It gives the same middle but never adds two large numbers, so it cannot overflow.

## The library version

C++ already has this search. `upper_bound(a.begin(), a.end(), x)` returns the first position with a value greater than $x$, which is what our function finds. `lower_bound` returns the first position with a value at least $x$. So `countAtMost` can be written as `upper_bound(a.begin(), a.end(), x) - a.begin()`. Use it in contests, but learn the loop too, because searching over answers needs it.

## Searching over the answer

Sometimes there is no array. For example: "what is the smallest speed that lets you finish within $T$ hours?" If a speed works, every faster speed works too. That is the same false-then-true split, so you can binary search over the speed and check each middle value with a small function. This is called binary search on the answer.

## Practice tips

- Solve a problem that counts values in a range $[l, r]$ of a sorted array, using two searches.
- Try a "smallest value that works" problem, such as the minimum time to make $K$ items with several machines.
- Write the loop from memory, then test it on an empty result, a full result and an array of size 1.
