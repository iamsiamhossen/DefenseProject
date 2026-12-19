---
title: "How to Read a Problem: Input, Output and Constraints"
category: Tutorial
summary: Read a problem in the right order, understand the input and output format, and use the constraints to decide how fast your solution must be before you write any code.
---

When you open your first contest problem, it is tempting to read the story once and start typing. Most wrong submissions from first-year students start right there. A problem statement has four parts, and each one tells you something different. This post shows you how to read them in order, using one small problem.

## A small problem

Here is the problem we will use.

> You are given $N$ numbers. Count how many pairs $(i, j)$ with $i < j$ have $a_i = a_j$.
>
> **Input.** The first line has $N$ ($1 \le N \le 2 \cdot 10^5$). The second line has $N$ integers $a_1, a_2, \ldots, a_N$ ($1 \le a_i \le 10^9$).
>
> **Output.** Print one integer: the number of such pairs.

Take the input `1 2 1 3 1` with $N = 5$. Let us count by hand. The value 1 appears at positions 1, 3 and 5. The pairs are (1, 3), (1, 5) and (3, 5). The values 2 and 3 appear only once, so they make no pairs. The answer is 3.

Doing it by hand first checks that you understood the question before you think about code.

## Part 1: the statement

The statement is the story and the question. Read it slowly and find the one sentence that says what you must compute. Here it is "count how many pairs have equal values". Notice small words like $i < j$. They mean the pair (1, 3) and the pair (3, 1) count as one pair, not two.

## Part 2: the input format

The input section tells you exactly what your program will read and in what order. Your program must read it in that order and nothing more. Do not print messages like "Enter N". The judge does not read them, and they will make your output wrong.

## Part 3: the output format

The output section tells you what to print. Here it is one integer. If it says "print each answer on its own line", do that. The judge compares your output with the correct output word by word, so extra words make it fail.

## Part 4: the constraints

Constraints are the limits on the input, like $1 \le N \le 2 \cdot 10^5$. Many beginners skip them. They are the most useful part of the statement, because they tell you how fast your solution must be.

To use them, you need the idea of time complexity. Time complexity is a rough count of how many steps your program takes as the input grows. We write it with big O notation. $O(N)$ means the steps grow like $N$. $O(N^2)$ means they grow like $N \times N$.

A useful rule: a judge can do about $10^8$ simple steps in one second. Now check the simple idea of trying every pair. That is about $N^2 / 2$ steps. With $N = 2 \cdot 10^5$, that is $2 \cdot 10^{10}$ steps. That is 200 times too slow, so the pair-by-pair idea will get Time Limit Exceeded, and we know it before writing any code.

This table gives a rough guide for a one-second limit.

| Largest $N$ | Complexity that usually fits |
|---|---|
| 10 | $O(N!)$ |
| 20 | $O(2^N)$ |
| 500 | $O(N^3)$ |
| 5,000 | $O(N^2)$ |
| $10^6$ | $O(N \log N)$ or $O(N)$ |
| $10^{18}$ | $O(\log N)$ or $O(1)$ |

For our problem, $N$ is up to $2 \cdot 10^5$, so we need $O(N \log N)$ or better.

Constraints on values matter too. The answer can be as large as $N(N-1)/2$, which is about $2 \cdot 10^{10}$. An `int` holds only up to about $2.1 \cdot 10^9$, so the answer needs `long long`.

## A faster idea

If we sort the numbers, equal values sit next to each other. Our example becomes `1 1 1 2 3`. Now we only need to know how many times each value appears. If a value appears $c$ times, it makes $c(c-1)/2$ pairs. The value 1 appears 3 times, which gives $3 \cdot 2 / 2 = 3$ pairs. The others appear once and give 0. The total is 3, the same as our hand count.

Sorting takes $O(N \log N)$ and the counting takes $O(N)$, so this fits easily.

```cpp
#include <bits/stdc++.h>
using namespace std;

int main() {
    int n;
    cin >> n;
    vector<long long> a(n);
    for (auto &x : a) cin >> x;
    sort(a.begin(), a.end());

    long long pairs = 0;
    int i = 0;
    while (i < n) {
        int j = i;
        while (j < n && a[j] == a[i]) j++;
        long long c = j - i;
        pairs += c * (c - 1) / 2;
        i = j;
    }
    cout << pairs << "\n";
}
```

Input:

```text
5
1 2 1 3 1
```

Output:

```text
3
```

## A reading routine

Each time you open a problem, follow these steps.

1. Read the statement and write the question in one sentence of your own.
2. Read the input and output sections and note the exact format.
3. Read the constraints and pick the complexity you need from the table.
4. Check the largest possible answer and pick `int` or `long long`.
5. Solve the sample input by hand and check that you get the sample output.

## Practice tips

- Take three problems you already solved and, for each one, write down the complexity the constraints allow before you look at your code again.
- Try counting problems where the answer can pass $2^{31}$, such as counting pairs or summing large values. They train you to check the answer size.
- Before you submit, always solve the samples by hand. If your hand answer differs from the sample, you have misread the statement.
